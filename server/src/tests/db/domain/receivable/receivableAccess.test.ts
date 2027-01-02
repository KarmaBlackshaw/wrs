import { randomUUID } from "node:crypto";
import { workspaceSchema, type TWorkspace } from "@wrs/contract/auth";
import { permissionSchema, type TPermission } from "@wrs/contract/permission";
import type { TPortedRpcName } from "@wrs/contract/rpc/index";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { countRows } from "../../support/countRows.ts";
import { insertBuyer } from "../../support/insertBuyer.ts";
import { insertDelivery } from "../../support/insertDelivery.ts";
import { insertDrawerSession } from "../../support/insertDrawerSession.ts";
import { keepOnlyPermissions } from "../../support/keepOnlyPermissions.ts";
import { openTripDesk, type TTripUser } from "../../support/openTripDesk.ts";

type TActorCase = { label: string; user: TTripUser; permissions: TPermission[]; held: TWorkspace[]; allowed: TPortedRpcName[] };

const READS: TPortedRpcName[] = ["list_payments", "list_receivables", "get_customer_ledger", "get_customer_statement", "get_credit_aging"];

const ACTORS: TActorCase[] = [
  { label: "only receivables.view", user: "rider1", permissions: ["receivables.view"], held: ["owner"], allowed: READS },
  {
    label: "only receivables.manage",
    user: "rider2",
    permissions: ["receivables.manage"],
    held: ["owner"],
    allowed: [...READS, "record_receivable_payment", "create_credit_adjustment"],
  },
  { label: "only receivables.collect", user: "washer", permissions: ["receivables.collect"], held: ["cashier"], allowed: ["create_payment"] },
  {
    label: "every permission except the receivables ones",
    user: "multi",
    permissions: permissionSchema.options.filter((permission) => !permission.startsWith("receivables.")),
    held: ["owner", "cashier", "rider"],
    allowed: [],
  },
];

let desk: Awaited<ReturnType<typeof openTripDesk>>;
let customerId: string;

const CALLS: { fn: TPortedRpcName; toPayload: () => object; saved: { payments: number; adjustments: number } }[] = [
  { fn: "create_payment", toPayload: () => ({ body: { customerId, amount: 1, method: "cash" } }), saved: { payments: 1, adjustments: 0 } },
  { fn: "record_receivable_payment", toPayload: () => ({ body: { customerId, amount: 1, method: "cash" } }), saved: { payments: 1, adjustments: 0 } },
  { fn: "create_credit_adjustment", toPayload: () => ({ body: { customerId, amount: 1, reason: "Access" } }), saved: { payments: 0, adjustments: 1 } },
  { fn: "list_payments", toPayload: () => ({ query: {} }), saved: { payments: 0, adjustments: 0 } },
  { fn: "list_receivables", toPayload: () => ({ query: {} }), saved: { payments: 0, adjustments: 0 } },
  { fn: "get_customer_ledger", toPayload: () => ({ id: customerId, query: {} }), saved: { payments: 0, adjustments: 0 } },
  {
    fn: "get_customer_statement",
    toPayload: () => ({ id: customerId, query: { from: "2026-03-01", to: "2026-03-31" } }),
    saved: { payments: 0, adjustments: 0 },
  },
  { fn: "get_credit_aging", toPayload: () => ({}), saved: { payments: 0, adjustments: 0 } },
];

const countSaved = async () => {
  const payments = await countRows({ db: desk.db, query: "select 1 from public.payments" });
  const adjustments = await countRows({ db: desk.db, query: "select 1 from public.credit_adjustments" });

  return { payments: payments ?? 0, adjustments: adjustments ?? 0 };
};

beforeAll(async () => {
  desk = await openTripDesk();
  const { db, ids } = desk;
  customerId = await insertBuyer({ db });
  await insertDelivery({ db, customerId, amount: 100000, createdAt: "2026-03-10T02:00:00.000Z" });

  for (const { user, permissions } of ACTORS) {
    await keepOnlyPermissions({ db, employeeId: ids[user], permissions });
  }

  await insertDrawerSession({ db, id: randomUUID(), cashierId: ids.washer });
  await desk.logIn(...ACTORS.map(({ user }) => user));
});

afterAll(async () => {
  await desk.close();
});

describe.each(ACTORS)("a role with $label", ({ user, held, allowed }) => {
  describe.each(workspaceSchema.options)("in the %s workspace", (workspace) => {
    test.each(CALLS)("$fn", async ({ fn, toPayload, saved }) => {
      const before = await countSaved();

      const response = await desk.send({ as: user, fn, payload: toPayload(), workspace });

      const after = await countSaved();

      if (held.includes(workspace) && allowed.includes(fn)) {
        expect(response.statusCode).toBe(200);
        expect(after).toEqual({ payments: before.payments + saved.payments, adjustments: before.adjustments + saved.adjustments });
      } else {
        expect(response.statusCode).toBe(403);

        expect(response.json()).toEqual(
          held.includes(workspace)
            ? { code: "auth.role_forbidden", message: "Your role can't do this." }
            : { code: "auth.role_not_held", message: "You don't hold that role." }
        );

        expect(after).toEqual(before);
      }
    });
  });
});
