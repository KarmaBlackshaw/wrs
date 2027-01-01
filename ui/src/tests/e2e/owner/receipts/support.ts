import type { Page } from "@playwright/test";
import type { TReceipt, TReceiptPage, TReceiptReport, TReceiptReportGroup } from "@wrs/contract/receipt";

import { filePath, fileUploadedAnswer, IS_NODE, scanPathOrSkip } from "../../support/backend.ts";
import type { TSupabaseMock } from "../../support/test.ts";

export const TINY_PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

export const MAIN_STATION = "00000000-0000-4000-8000-500100000001";
export const MEALS = "00000000-0000-4000-8000-500200000001";
export const LUNCH = "00000000-0000-4000-8000-500200000011";
export const FUEL = "00000000-0000-4000-8000-500200000021";
export const REIMBURSABLE = "00000000-0000-4000-8000-500300000001";
export const TAX_DEDUCTIBLE = "00000000-0000-4000-8000-500300000002";
export const NEEDS_REVIEW = "00000000-0000-4000-8000-500300000003";

const OWNER = { createdBy: "00000000-0000-4000-8000-000100000001", createdByName: "Demo Owner" };

export const JOLLIBEE: TReceipt = {
  id: "00000000-0000-4000-8000-500400000001",
  fileId: "00000000-0000-4000-8000-500500000001",
  businessId: MAIN_STATION,
  businessName: "Main refilling station",
  categoryId: LUNCH,
  categoryLabel: "Meals › Lunch",
  tags: [{ id: REIMBURSABLE, name: "Reimbursable" }],
  merchant: "Jollibee Taytay",
  date: "2026-12-10",
  total: 45000,
  tax: 4821,
  note: "Crew lunch",
  ...OWNER,
  createdAt: "2026-12-10T05:00:00.000Z",
  updatedAt: "2026-12-10T05:00:00.000Z",
};

export const SHELL: TReceipt = {
  id: "00000000-0000-4000-8000-500400000002",
  fileId: "00000000-0000-4000-8000-500500000002",
  businessId: null,
  businessName: null,
  categoryId: FUEL,
  categoryLabel: "Transport › Fuel",
  tags: [],
  merchant: "Shell Ortigas",
  date: "2026-12-09",
  total: 120000,
  tax: 12857,
  note: null,
  ...OWNER,
  createdAt: "2026-12-09T05:00:00.000Z",
  updatedAt: "2026-12-09T05:00:00.000Z",
};

export const HARDWARE: TReceipt = {
  id: "00000000-0000-4000-8000-500400000003",
  fileId: "00000000-0000-4000-8000-500500000003",
  businessId: MAIN_STATION,
  businessName: "Main refilling station",
  categoryId: null,
  categoryLabel: null,
  tags: [
    { id: NEEDS_REVIEW, name: "Needs review" },
    { id: TAX_DEDUCTIBLE, name: "Tax deductible" },
  ],
  merchant: "Handyman Hardware",
  date: "2026-12-08",
  total: 8500,
  tax: 0,
  note: null,
  ...OWNER,
  createdAt: "2026-12-08T05:00:00.000Z",
  updatedAt: "2026-12-08T05:00:00.000Z",
};

export const RECEIPTS = [JOLLIBEE, SHELL, HARDWARE];

export function withReceipts(body: TReceiptPage, items: TReceipt[] = RECEIPTS, total = items.length): TReceiptPage {
  return {
    ...body,
    items,
    total,
    totals: { total: items.reduce((sum, item) => sum + item.total, 0), tax: items.reduce((sum, item) => sum + item.tax, 0) },
  };
}

export function serveReceiptPhotos(supa: TSupabaseMock, receipts: TReceipt[] = RECEIPTS) {
  for (const { fileId } of receipts) {
    supa.file(fileId, { contentType: "image/png", body: TINY_PNG });
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value != null && !Array.isArray(value);
}

export function echoCreatedFile(supa: TSupabaseMock) {
  supa.rpc("create_file", {
    fixture: "receipts/file-create-missing-object",
    status: 200,
    transform: (_body, { body }) => {
      const { id, originalName } = isRecord(body) ? body : {};

      return {
        id,
        originalName,
        mime: "image/png",
        size: TINY_PNG.length,
        uploadedBy: OWNER.createdBy,
        uploadedByName: OWNER.createdByName,
        createdAt: "2026-12-11T05:00:00.000Z",
      };
    },
  });
}

export async function mockReceiptStorage(page: Page) {
  const uploads: string[] = [];
  const removals: string[][] = [];
  const filesPath = filePath();

  await page.route(
    (url) => url.pathname.startsWith(filesPath),
    async (route) => {
      const request = route.request();
      const { pathname } = new URL(request.url());

      if (request.method() === "POST") {
        const id = pathname.split("/").at(-1) ?? "";

        uploads.push(id);

        return route.fulfill(fileUploadedAnswer(id));
      }

      if (request.method() === "DELETE" && IS_NODE) {
        const id = pathname.split("/").at(-1) ?? "";

        removals.push([id]);

        return route.fulfill({ status: 204 });
      }

      if (request.method() === "DELETE") {
        const payload = request.postDataJSON();
        const prefixes: string[] = isRecord(payload) && Array.isArray(payload.prefixes) ? payload.prefixes : [];

        removals.push(prefixes);

        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(prefixes.map((name) => ({ name }))) });
      }

      return route.fallback();
    }
  );

  return { uploads, removals };
}

export const SCAN_UNAVAILABLE = {
  status: 503,
  body: { code: "receipt.scan_unavailable", message: "Receipt scanning isn't set up.", details: null, hint: null },
};

export async function mockReceiptScan(page: Page, response: { status: number; body: unknown } = SCAN_UNAVAILABLE) {
  const calls: unknown[] = [];
  const scanPath = scanPathOrSkip();

  await page.route(
    (url) => url.pathname === scanPath,
    (route) => {
      calls.push(route.request().postDataJSON());

      return route.fulfill({ status: response.status, contentType: "application/json", body: JSON.stringify(response.body) });
    }
  );

  return calls;
}

function groupBy(items: TReceipt[], labelOf: (item: TReceipt) => string): TReceiptReportGroup[] {
  const groups = new Map<string, TReceiptReportGroup>();

  for (const item of items) {
    const label = labelOf(item);
    const group = groups.get(label) ?? { label, count: 0, total: 0 };

    groups.set(label, { label, count: group.count + 1, total: group.total + item.total });
  }

  return [...groups.values()];
}

export function withReportItems(body: TReceiptReport, items: TReceipt[] = RECEIPTS): TReceiptReport {
  return {
    ...body,
    items,
    totals: { count: items.length, total: items.reduce((sum, item) => sum + item.total, 0), tax: items.reduce((sum, item) => sum + item.tax, 0) },
    byCategory: groupBy(items, (item) => item.categoryLabel ?? "Uncategorized"),
    byBusiness: groupBy(items, (item) => item.businessName ?? "Personal"),
  };
}
