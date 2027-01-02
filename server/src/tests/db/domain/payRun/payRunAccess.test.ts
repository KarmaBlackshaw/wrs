import { randomUUID } from "node:crypto";
import type { TPermission } from "@wrs/contract/permission";
import type { TPortedRpcName } from "@wrs/contract/rpc/index";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { addPayEmployee } from "../../support/addPayEmployee.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { resetPayroll } from "../../support/resetPayroll.ts";
import { runRpc } from "../../support/runRpc.ts";

const CALLS: readonly { fn: TPortedRpcName; isWrite: boolean }[] = [
  { fn: "list_pay_runs", isWrite: false },
  { fn: "get_pay_run", isWrite: false },
  { fn: "create_pay_run", isWrite: true },
  { fn: "recompute_pay_run", isWrite: true },
  { fn: "finalize_pay_run", isWrite: true },
];

let seeded: Awaited<ReturnType<typeof openSeededDb>>;

const toRawArgs = (fn: TPortedRpcName) => {
  if (fn === "list_pay_runs") {
    return {};
  }

  if (fn === "create_pay_run") {
    return { body: { frequency: "weekly", periodStart: "2026-06-01", periodEnd: "2026-06-07" } };
  }

  return { id: randomUUID() };
};

const addActor = async (permissions: readonly TPermission[]) => {
  const { db } = seeded;
  const id = await addPayEmployee({ db, role: "washer", plan: { frequency: "monthly" } });

  await db
    .insertInto("employee_permission_overrides")
    .values(permissions.map((permission) => ({ employee_id: id, permission, effect: "grant" })))
    .execute();

  return id;
};

const isRefused = async ({ fn, actorId }: { fn: TPortedRpcName; actorId: string }) => {
  try {
    await runRpc({ db: seeded.db, fn, rawArgs: toRawArgs(fn), actorId, now: new Date("2026-06-15T04:00:00.000Z") });

    return false;
  } catch (error) {
    return typeof error === "object" && error != null && "statusCode" in error && error.statusCode === 403;
  }
};

beforeAll(async () => {
  seeded = await openSeededDb();
});

beforeEach(async () => {
  await resetPayroll(seeded.db);
});

afterAll(async () => {
  await seeded.db.destroy();
});

test.each<{ permissions: TPermission[]; canRead: boolean; canWrite: boolean }>([
  { permissions: ["payroll.view"], canRead: true, canWrite: false },
  { permissions: ["payroll.manage"], canRead: true, canWrite: true },
  { permissions: [], canRead: false, canWrite: false },
])("with $permissions the pay runs can be read: $canRead, and written: $canWrite", async ({ permissions, canRead, canWrite }) => {
  const actorId = await addActor(["inventory.view", ...permissions]);
  const refused: Record<string, boolean> = {};

  for (const { fn } of CALLS) {
    refused[fn] = await isRefused({ fn, actorId });
  }

  expect(refused).toEqual(Object.fromEntries(CALLS.map(({ fn, isWrite }) => [fn, isWrite ? !canWrite : !canRead])));
});
