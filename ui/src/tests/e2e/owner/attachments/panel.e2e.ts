import type { Page, Request } from "@playwright/test";
import type { TAttachment, TAttachmentList } from "@wrs/contract/attachment";
import { MAX_FILE_BYTES } from "@wrs/contract/rules/fileLimits";

import { filePath, fileUploadedAnswer, IS_NODE } from "../../support/backend.ts";
import { expect, test, type TSupabaseMock } from "../../support/test.ts";
import { SERVER_ERROR } from "../back-office/errors.ts";

const ORDERED_PO = "00000000-0000-4000-8000-003700000001";

const IMAGE_ATTACHMENT_ID = "00000000-0000-4000-8000-00ff00000011";

const IMAGE_FILE_ID = "00000000-0000-4000-8000-00ff00000012";

const TINY_PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

const TINY_PDF =
  "%PDF-1.1\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 72 72]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF";

const PDF_BYTES = Buffer.from(TINY_PDF);

const DETAIL = "purchase-orders/detail-ordered";

function mockOrder(supa: TSupabaseMock) {
  supa.rpc("get_purchase_order", DETAIL);
  supa.rpc("list_attachments", "attachments/list-purchase-order");
  supa.rpc("list_supplier_options", "suppliers/options");
  supa.rpc("list_products", "products/list");
  supa.rpc("list_consumables", "consumables/list");
}

function pdfAttachment(supa: TSupabaseMock): TAttachment {
  return supa.fixture("create_attachment", "attachments/create-pdf-owner");
}

function imageAttachment(supa: TSupabaseMock): TAttachment {
  return { ...pdfAttachment(supa), id: IMAGE_ATTACHMENT_ID, fileId: IMAGE_FILE_ID, originalName: "counter.png", mime: "image/png" };
}

function listOf(items: (supa: TSupabaseMock) => TAttachment[], { canAdd = true }: { canAdd?: boolean } = {}) {
  return (supa: TSupabaseMock) =>
    supa.rpc("list_attachments", {
      fixture: "attachments/list-purchase-order",
      transform: (body): TAttachmentList => ({ ...body, items: items(supa), canAdd }),
    });
}

function trackStorage(page: Page) {
  const urls: string[] = [];
  const filesPath = filePath();

  page.on("request", (request) => {
    if (request.url().includes(`${filesPath}/`)) {
      urls.push(`${request.method()} ${new URL(request.url()).pathname.split("/").at(-1)}`);
    }
  });

  return urls;
}

async function mockUpload(page: Page) {
  const uploads: { id: string; contentType: string | undefined }[] = [];

  await page.route(`**${filePath()}/*`, async (route) => {
    const request = route.request();

    if (request.method() !== "POST") {
      return route.fallback();
    }

    const id = new URL(request.url()).pathname.split("/").at(-1) ?? "";

    uploads.push({ id, contentType: request.headers()["content-type"]?.split(";")[0] });

    return route.fulfill(fileUploadedAnswer(id));
  });

  return uploads;
}

test.describe("Owner attachment panel on a purchase order", () => {
  test("lists the attachments with name, author and date, and previews an image but not a PDF", async ({ page, supa }) => {
    mockOrder(supa);
    listOf((mocked) => [pdfAttachment(mocked), imageAttachment(mocked)])(supa);
    supa.file(IMAGE_FILE_ID, { contentType: "image/png", body: TINY_PNG });
    const storage = trackStorage(page);

    await page.goto(`/owner/inventory/purchase-orders/${ORDERED_PO}`);
    await expect(page.getByTestId("attachment-panel-list")).toBeVisible();

    const pdf = pdfAttachment(supa);
    const image = imageAttachment(supa);

    expect(pdf.createdAt).toBe("2026-12-11T03:35:16.933Z");
    const pdfThumb = page.getByTestId("attachment-thumb").filter({ hasText: pdf.originalName });
    const imageThumb = page.getByTestId("attachment-thumb").filter({ hasText: image.originalName });

    await expect(page.getByTestId("attachment-thumb")).toHaveCount(2);
    await expect(pdfThumb.getByTestId("attachment-thumb-name")).toHaveText(pdf.originalName);
    await expect(pdfThumb.getByTestId("attachment-thumb-meta")).toHaveText(`${pdf.createdByName} · 11 Dec 2026`);
    await expect(imageThumb.getByTestId("attachment-thumb-name")).toHaveText("counter.png");
    await expect(pdfThumb.getByTestId("attachment-thumb-image")).toHaveCount(0);
    await expect(imageThumb.getByTestId("attachment-thumb-image")).toHaveAttribute("src", /^blob:/);
    await expect(imageThumb.getByTestId("attachment-thumb-image")).toHaveJSProperty("naturalWidth", 1);
    expect(storage).toEqual([`GET ${IMAGE_FILE_ID}`]);
    expect(supa.calls("list_attachments")).toEqual([{ query: { recordType: "purchase_order", recordId: ORDERED_PO } }]);
  });

  test("opening a PDF thumb downloads the file from storage into a new tab", async ({ page, supa }) => {
    mockOrder(supa);
    listOf((mocked) => [pdfAttachment(mocked)])(supa);

    await page.goto(`/owner/inventory/purchase-orders/${ORDERED_PO}`);
    await expect(page.getByTestId("attachment-thumb")).toHaveCount(1);

    const pdf = pdfAttachment(supa);

    supa.file(pdf.fileId, { contentType: "application/pdf", body: PDF_BYTES });

    const pdfPath = filePath(pdf.fileId);
    const requested = page.waitForRequest((request) => request.url().includes(pdfPath));
    const popup = page.waitForEvent("popup");

    await page.getByTestId("attachment-thumb-open").click();
    await requested;
    await popup;
  });

  test("shows the empty state with both add buttons when the record has no attachments", async ({ page, supa }) => {
    mockOrder(supa);

    await page.goto(`/owner/inventory/purchase-orders/${ORDERED_PO}`);

    await expect(page.getByTestId("attachment-panel").getByTestId("empty-state-title")).toHaveText("No attachments yet");
    await expect(page.getByTestId("attachment-panel-take-photo")).toBeVisible();
    await expect(page.getByTestId("attachment-panel-choose-file")).toBeVisible();
    await expect(page.getByTestId("attachment-panel-list")).toHaveCount(0);
  });

  test("offers no add or remove control when the viewer may not edit the record", async ({ page, supa }) => {
    mockOrder(supa);

    supa.rpc("list_attachments", {
      fixture: "attachments/list-purchase-order",
      transform: (body): TAttachmentList => ({ ...body, items: [{ ...pdfAttachment(supa), canRemove: false }], canAdd: false }),
    });

    await page.goto(`/owner/inventory/purchase-orders/${ORDERED_PO}`);

    await expect(page.getByTestId("attachment-thumb")).toHaveCount(1);
    await expect(page.getByTestId("attachment-panel-take-photo")).toHaveCount(0);
    await expect(page.getByTestId("attachment-panel-choose-file")).toHaveCount(0);
    await expect(page.getByTestId("attachment-thumb-remove")).toHaveCount(0);
  });

  test("a failed load shows the error and Retry recovers", async ({ page, supa, qaGuard }) => {
    mockOrder(supa);
    qaGuard.expect({ kind: "http", status: 500, url: /\/rpc\/list_attachments/ });
    supa.rpc("list_attachments", SERVER_ERROR);

    await page.goto(`/owner/inventory/purchase-orders/${ORDERED_PO}`);

    await expect(page.getByTestId("attachment-panel").getByTestId("empty-state-title")).toHaveText("Couldn't load attachments");

    listOf((mocked) => [pdfAttachment(mocked)])(supa);
    await page.getByTestId("attachment-panel-retry").click();

    await expect(page.getByTestId("attachment-thumb")).toHaveCount(1);
    expect(supa.calls("list_attachments")).toHaveLength(2);
  });

  test("the add buttons offer photos and files, and Choose file takes several", async ({ page, supa }) => {
    mockOrder(supa);

    await page.goto(`/owner/inventory/purchase-orders/${ORDERED_PO}`);
    await expect(page.getByTestId("attachment-panel-take-photo")).toBeVisible();

    const panel = page.getByTestId("attachment-panel");
    const photoInput = panel.locator('input[type="file"][capture]');
    const fileInput = panel.locator('input[type="file"][multiple]');

    await expect(photoInput).toHaveAttribute("accept", "image/*");
    await expect(photoInput).toHaveAttribute("capture", "environment");
    await expect(fileInput).toHaveAttribute("accept", "image/png,image/jpeg,image/webp,image/heic,application/pdf");

    const [photoChooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByTestId("attachment-panel-take-photo").click()]);

    expect(photoChooser.isMultiple()).toBe(false);
    await photoChooser.setFiles([]);

    const [fileChooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByTestId("attachment-panel-choose-file").click()]);

    expect(fileChooser.isMultiple()).toBe(true);
  });
});

function mockRegistration(supa: TSupabaseMock) {
  const { size, createdBy, createdByName, createdAt } = pdfAttachment(supa);

  supa.rpc("create_file", {
    fixture: "attachments/create-pdf-owner",
    transform: (_body, args: { body: { id: string; originalName: string } }) => ({
      id: args.body.id,
      originalName: args.body.originalName,
      mime: "application/pdf",
      size,
      uploadedBy: createdBy,
      uploadedByName: createdByName,
      createdAt,
    }),
  });
}

test.describe("Owner attaching files", () => {
  test("a picked file is uploaded, registered on the record and listed", async ({ page, supa }) => {
    mockOrder(supa);
    mockRegistration(supa);
    supa.rpc("create_attachment", "attachments/create-pdf-owner");

    const uploads = await mockUpload(page);

    await page.goto(`/owner/inventory/purchase-orders/${ORDERED_PO}`);
    await expect(page.getByTestId("attachment-panel-choose-file")).toBeVisible();

    listOf((mocked) => [{ ...pdfAttachment(mocked), originalName: "invoice.pdf" }])(supa);

    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByTestId("attachment-panel-choose-file").click()]);

    await chooser.setFiles({ name: "invoice.pdf", mimeType: "application/pdf", buffer: PDF_BYTES });

    await expect(page.getByTestId("attachment-thumb-name")).toHaveText("invoice.pdf");
    expect(uploads).toHaveLength(1);
    expect(uploads[0]?.contentType).toBe(IS_NODE ? "application/pdf" : "multipart/form-data");

    const fileId = uploads[0]?.id;

    expect(supa.calls("create_file")).toEqual([{ body: { id: fileId, originalName: "invoice.pdf" } }]);
    expect(supa.calls("create_attachment")).toEqual([{ body: { recordType: "purchase_order", recordId: ORDERED_PO, fileId } }]);
    expect(supa.calls("list_attachments")).toHaveLength(2);
  });

  test("a file over 10 MB is refused before any upload", async ({ page, supa, qaGuard }) => {
    mockOrder(supa);
    mockRegistration(supa);

    const uploads: string[] = [];
    const filesPath = filePath();

    if (!IS_NODE) {
      qaGuard.expect({ kind: "http", status: 413, url: /\/storage\/v1\/object\/files\// });
    }

    await page.route(`**${filesPath}/*`, async (route) => {
      const request = route.request();

      if (request.method() !== "POST") {
        return route.fallback();
      }

      const id = new URL(request.url()).pathname.split("/").at(-1) ?? "";

      uploads.push(id);

      if (IS_NODE) {
        return route.fulfill(fileUploadedAnswer(id));
      }

      return route.fulfill({
        status: 413,
        contentType: "application/json",
        body: JSON.stringify({ statusCode: "413", error: "Payload too large", message: "The object exceeded the maximum allowed size" }),
      });
    });

    await page.goto(`/owner/inventory/purchase-orders/${ORDERED_PO}`);
    await expect(page.getByTestId("attachment-panel-choose-file")).toBeVisible();

    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByTestId("attachment-panel-choose-file").click()]);

    await chooser.setFiles({ name: "counter.png", mimeType: "image/png", buffer: Buffer.alloc(MAX_FILE_BYTES + 1) });

    await expect(page.getByTestId("toast-message")).toHaveText("The file is larger than 10 MB.");
    expect(uploads).toHaveLength(IS_NODE ? 0 : 1);
    expect(supa.calls("create_file")).toEqual([]);
    expect(supa.calls("create_attachment")).toEqual([]);
  });

  test("several picked files are attached one after the other and the list reloads once", async ({ page, supa }) => {
    mockOrder(supa);
    mockRegistration(supa);
    supa.rpc("create_attachment", "attachments/create-pdf-owner");

    const uploads = await mockUpload(page);

    await page.goto(`/owner/inventory/purchase-orders/${ORDERED_PO}`);
    await expect(page.getByTestId("attachment-panel-choose-file")).toBeVisible();

    listOf((mocked) => [{ ...pdfAttachment(mocked), originalName: "invoice.pdf" }, imageAttachment(mocked)])(supa);
    supa.file(IMAGE_FILE_ID, { contentType: "image/png", body: TINY_PNG });

    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByTestId("attachment-panel-choose-file").click()]);

    await chooser.setFiles([
      { name: "invoice.pdf", mimeType: "application/pdf", buffer: PDF_BYTES },
      { name: "counter.png", mimeType: "image/png", buffer: TINY_PNG },
    ]);

    await expect(page.getByTestId("attachment-thumb")).toHaveCount(2);
    expect(uploads.map(({ id }) => id)).toHaveLength(2);

    expect(supa.calls<"create_file", { body: { originalName: string } }>("create_file").map(({ body }) => body.originalName)).toEqual([
      "invoice.pdf",
      "counter.png",
    ]);

    expect(supa.calls("create_attachment")).toHaveLength(2);
    expect(supa.calls("list_attachments")).toHaveLength(2);
  });

  test("a rejected attachment shows the reason, skips the remaining files and still reloads the list", async ({ page, supa, qaGuard }) => {
    mockOrder(supa);
    mockRegistration(supa);
    supa.rpc("create_attachment", "attachments/create-missing-file-owner");
    const uploads = await mockUpload(page);

    qaGuard.expect({ kind: "http", status: 422, url: /\/rpc\/create_attachment/ });

    await page.goto(`/owner/inventory/purchase-orders/${ORDERED_PO}`);
    await expect(page.getByTestId("attachment-panel-choose-file")).toBeVisible();

    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByTestId("attachment-panel-choose-file").click()]);

    await chooser.setFiles([
      { name: "invoice.pdf", mimeType: "application/pdf", buffer: PDF_BYTES },
      { name: "second.pdf", mimeType: "application/pdf", buffer: PDF_BYTES },
    ]);

    await expect(page.getByTestId("toast-message")).toHaveText("Referenced record not found.");
    await expect.poll(() => supa.calls("list_attachments").length).toBe(2);
    expect(uploads).toHaveLength(1);
    expect(supa.calls("create_file")).toHaveLength(1);
    expect(supa.calls("create_attachment")).toHaveLength(1);
    await expect(page.getByTestId("attachment-thumb")).toHaveCount(0);
  });
});

test.describe("Node attachment upload", () => {
  test.skip(!IS_NODE, "These checks cover the Node server transport");

  test("an upload answered with 401 sends the person to login and registers nothing", async ({ page, supa, qaGuard }) => {
    mockOrder(supa);
    mockRegistration(supa);
    qaGuard.expect({ kind: "http", status: 401, url: /\/api\/files\// });

    await page.route(`**${filePath()}/*`, (route) =>
      route.fulfill({
        status: 401,
        contentType: "application/json",
        body: JSON.stringify({ code: "unauthorized", message: "Your session has expired. Log in again." }),
      })
    );

    const rpcInFlight = new Set<Request>();

    page.on("request", (request) => {
      if (request.url().includes("/api/rpc/")) {
        rpcInFlight.add(request);
      }
    });

    page.on("requestfinished", (request) => rpcInFlight.delete(request));
    page.on("requestfailed", (request) => rpcInFlight.delete(request));

    let isLoginPageHeld = false;

    await page.route("**/src/pages/login.vue", async (route) => {
      isLoginPageHeld = true;
      await expect.poll(() => rpcInFlight.size).toBe(0);
      await route.continue();
    });

    await page.goto(`/owner/inventory/purchase-orders/${ORDERED_PO}`);
    await expect(page.getByTestId("attachment-panel-choose-file")).toBeVisible();

    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByTestId("attachment-panel-choose-file").click()]);

    await chooser.setFiles({ name: "invoice.pdf", mimeType: "application/pdf", buffer: PDF_BYTES });

    await expect(page).toHaveURL(new RegExp(`/login\\?redirect=/owner/inventory/purchase-orders/${ORDERED_PO}$`));
    await expect(page.getByTestId("login-title")).toHaveText("Log in");
    expect(isLoginPageHeld).toBe(true);
    expect(supa.calls("create_file")).toEqual([]);
  });
});

test.describe("Owner removing attachments", () => {
  function mockRemovable(supa: TSupabaseMock) {
    mockOrder(supa);
    listOf((mocked) => [pdfAttachment(mocked), imageAttachment(mocked)])(supa);
    supa.file(IMAGE_FILE_ID, { contentType: "image/png", body: TINY_PNG });
  }

  test("Remove asks first, then removes the attachment, says so and reloads the list", async ({ page, supa }) => {
    mockRemovable(supa);
    supa.rpc("delete_attachment", { fixture: "attachments/create-pdf-owner", transform: (body) => ({ ...body, canRemove: false }) });

    await page.goto(`/owner/inventory/purchase-orders/${ORDERED_PO}`);
    await expect(page.getByTestId("attachment-thumb")).toHaveCount(2);

    const pdf = pdfAttachment(supa);

    await page.getByTestId("attachment-thumb").filter({ hasText: pdf.originalName }).getByTestId("attachment-thumb-remove").click();
    await expect(page.getByTestId("confirm-dialog-message")).toHaveText(pdf.originalName);

    listOf((mocked) => [imageAttachment(mocked)])(supa);
    await page.getByTestId("confirm-dialog-confirm").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Attachment removed");
    await expect(page.getByTestId("attachment-thumb")).toHaveCount(1);
    await expect(page.getByTestId("attachment-thumb-name")).toHaveText("counter.png");
    expect(supa.calls("delete_attachment")).toEqual([{ id: pdf.id }]);
    expect(supa.calls("list_attachments")).toHaveLength(2);
  });

  test("declining the confirmation removes nothing", async ({ page, supa }) => {
    mockRemovable(supa);

    await page.goto(`/owner/inventory/purchase-orders/${ORDERED_PO}`);
    await expect(page.getByTestId("attachment-thumb")).toHaveCount(2);
    await page.getByTestId("attachment-thumb-remove").first().click();
    await page.getByTestId("confirm-dialog-cancel").click();

    await expect(page.getByTestId("confirm-dialog-message")).toBeHidden();
    await expect(page.getByTestId("attachment-thumb")).toHaveCount(2);
    expect(supa.calls("delete_attachment")).toEqual([]);
    expect(supa.calls("list_attachments")).toHaveLength(1);
  });

  test("a refused removal shows the reason and keeps the attachment", async ({ page, supa, qaGuard }) => {
    mockRemovable(supa);
    supa.rpc("delete_attachment", "attachments/delete-missing-owner");
    qaGuard.expect({ kind: "http", status: 404, url: /\/rpc\/delete_attachment/ });

    await page.goto(`/owner/inventory/purchase-orders/${ORDERED_PO}`);
    await expect(page.getByTestId("attachment-thumb")).toHaveCount(2);
    await page.getByTestId("attachment-thumb-remove").first().click();
    await page.getByTestId("confirm-dialog-confirm").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Not found.");
    await expect(page.getByTestId("attachment-thumb")).toHaveCount(2);
    expect(supa.calls("list_attachments")).toHaveLength(1);
  });
});
