import { z } from "zod";
import type { TFunctionCases, TWrittenCase } from "../../types.ts";

const OWNER_ID = "00000000-0000-4000-8000-000100000001";
const CATEGORY_ID = "55555555-5555-4555-8555-555555555551";
const UNKNOWN_ID = "55555555-5555-4555-8555-555555555559";

export const CUSTOMER_ID = "55555555-5555-4555-8555-555555555552";
export const SUPPLIER_ID = "55555555-5555-4555-8555-555555555553";
export const OTHER_SUPPLIER_ID = "55555555-5555-4555-8555-555555555554";

const AT = "2026-06-01T02:00:00.000Z";

const actor = { actorId: OWNER_ID, workspace: "owner", now: AT };

const chargeBody = { customerId: CUSTOMER_ID, amount: 1000, ratePercent: 4.25, password: "first password" };

const setup = [
  `insert into public.expense_categories (id, created_at, updated_at, name) values ('${CATEGORY_ID}', '${AT}', '${AT}', 'Toy category')`,
  `insert into public.customers (id, created_at, updated_at, first_name, last_name, phone, address, credit_limit) values ('${CUSTOMER_ID}', '${AT}', '${AT}', 'Toy', 'Customer', 'toy phone', 'Gate 1', 500)`,
  `insert into public.suppliers (id, created_at, updated_at, name) values ('${SUPPLIER_ID}', '${AT}', '${AT}', 'Toy supplier'), ('${OTHER_SUPPLIER_ID}', '${AT}', '${AT}', 'Other toy supplier')`,
];

const TAKE_PERMISSION_AWAY = `insert into public.employee_permission_overrides (employee_id, permission, effect) values ('${OWNER_ID}', 'expenses.manage', 'remove')`;

const toChargeCase = (name: string, changes: Partial<typeof chargeBody> = {}): TWrittenCase => ({
  ...actor,
  name,
  args: { body: { ...chargeBody, ...changes } },
  setup,
});

const toRemoveCase = (name: string, id: string): TWrittenCase => ({ ...actor, name, args: { id }, setup });

export const toyChargeArgs = z.object({
  body: z.object({
    customerId: z.uuid(),
    amount: z.int().min(1).max(100_000),
    ratePercent: z.number().min(0).max(100),
    password: z.string().min(1).max(72),
  }),
});

const toyCharge: TFunctionCases = {
  args: toyChargeArgs,
  result: z.strictObject({
    balance: z.int(),
    day: z.iso.date(),
    entries: z.array(z.strictObject({ id: z.uuid(), note: z.string(), amount: z.int() })),
  }),
  cases: [
    toChargeCase("charge"),
    toChargeCase("fee just under a half", { amount: 999, ratePercent: 4.25 }),
    toChargeCase("no fee", { ratePercent: 0 }),
    toChargeCase("over the limit", { amount: 60_000 }),
    toChargeCase("unknown customer", { customerId: UNKNOWN_ID }),
    { ...toChargeCase("permission taken away"), setup: [...setup, TAKE_PERMISSION_AWAY] },
  ],
  races: [],
};

const toyRemove: TFunctionCases = {
  args: z.object({ id: z.uuid() }),
  result: z.null(),
  cases: [toRemoveCase("remove", SUPPLIER_ID), toRemoveCase("unknown supplier", UNKNOWN_ID)],
  races: [],
};

const toyListTied: TFunctionCases = {
  args: z.object({}),
  result: z.array(z.strictObject({ id: z.uuid(), name: z.string() })),
  cases: Array.from({ length: 20 }, (_, index) => ({ ...actor, name: `list ${index + 1}`, args: {} })),
  races: [],
};

export const toyCases = { toy_charge: toyCharge, toy_remove: toyRemove, toy_list_tied: toyListTied };
