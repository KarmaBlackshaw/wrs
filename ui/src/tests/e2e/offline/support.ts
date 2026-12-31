import type { BrowserContext, Page } from "@playwright/test";

import { pushFixture, pushedBatches } from "../rider/support.ts";
import type { TRpc } from "../support/rpc.ts";
import { expect, type TSupabaseMock } from "../support/test.ts";

export const QUEUED_TOAST = "Saved offline. It will sync when you're back online.";

export const CONNECTION_ERROR = "Can't reach the server. Check your connection.";

const FUNCTIONS_KEY = "wrs-offline-functions";

export type TQueuedCtx = { page: Page; supa: TSupabaseMock };

type TQueuedStep = (ctx: TQueuedCtx) => Promise<void>;

export type TQueuedCase = {
  name: string;
  fns: TRpc[];
  toastCount?: number;
  shot?: string;
  mock: (supa: TSupabaseMock) => void;
  open: TQueuedStep;
  act: TQueuedStep;
  after: TQueuedStep;
};

export async function addSupplier(page: Page, name: string) {
  await page.getByTestId("suppliers-add").click();
  await page.getByTestId("supplier-form-name").fill(name);
  await page.getByTestId("supplier-form-submit").click();
}

export async function seedOfflineFunctions(page: Page, supa: TSupabaseMock) {
  const manifest = JSON.stringify(supa.fixture("get_offline_functions", "sync/offline-functions"));

  await page.addInitScript(
    ({ key, value }) => {
      if (localStorage.getItem(key) == null) {
        localStorage.setItem(key, value);
      }
    },
    { key: FUNCTIONS_KEY, value: manifest }
  );
}

export async function clientNavigate(page: Page, path: string) {
  await page.evaluate((to) => {
    history.pushState(null, "", to);
    dispatchEvent(new PopStateEvent("popstate", { state: null }));
  }, path);
}

export async function runQueuedCase({
  page,
  context,
  supa,
  capturedAt,
  qaShot,
  queued,
}: {
  page: Page;
  context: BrowserContext;
  supa: TSupabaseMock;
  capturedAt: string;
  qaShot: (name: string) => Promise<unknown>;
  queued: TQueuedCase;
}) {
  const ctx = { page, supa };

  await page.clock.setFixedTime(capturedAt);
  queued.mock(supa);
  supa.rpc("push_ops", pushFixture("sync/push-rpc-supplier-applied"));
  await seedOfflineFunctions(page, supa);

  await queued.open(ctx);
  await context.setOffline(true);
  await expect(page.getByTestId("sync-status")).toHaveText("Offline");

  await queued.act(ctx);

  await expect(page.getByTestId("toast-message")).toHaveText(Array.from({ length: queued.toastCount ?? 1 }, () => QUEUED_TOAST));
  await queued.after(ctx);

  await expect(page.getByTestId("sync-status")).toHaveText(`Offline · ${queued.fns.length} pending`);

  if (queued.shot != null) {
    await qaShot(queued.shot);
  }

  await context.setOffline(false);

  await expect(page.getByTestId("sync-status")).toHaveText("Synced");

  const batches = pushedBatches(supa);

  expect(batches).toHaveLength(1);
  expect(batches[0]?.map((op) => op.kind)).toEqual(queued.fns.map(() => "rpc.call"));
  expect(batches[0]).toEqual(queued.fns.map((fn) => expect.objectContaining({ payload: expect.objectContaining({ fn }) })));

  for (const fn of queued.fns) {
    expect(supa.calls(fn)).toHaveLength(0);
  }
}
