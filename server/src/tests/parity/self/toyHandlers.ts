import { randomUUID } from "node:crypto";
import { sql, type RawBuilder, type Transaction } from "kysely";
import { z } from "zod";
import type { TDatabase } from "../../../db/createDb.ts";
import { DomainError, type TDomainErrorOptions } from "../../../lib/errors/domainError.ts";
import { isJsonObject } from "../build/isJsonObject.ts";
import type { TJson, TJsonObject, TParityCall, TParityHandler, TParityTarget } from "../types.ts";
import { requirePermission } from "./support/requirePermission.ts";
import { OTHER_SUPPLIER_ID, toyChargeArgs } from "./support/toyCases.ts";
import { writeOnSecondConnection } from "./support/writeOnSecondConnection.ts";

type TTrx = Transaction<TDatabase>;
type TEntry = { id: string; note: string; amount: number };
type TTag = { id: string; name: string };
type TChargeResult = { balance: number; day: string; entries: TEntry[] };

export type TChargeSteps = {
  permission: string | undefined;
  toArgs: (args: TJsonObject) => TJsonObject;
  argsSchema: typeof toyChargeArgs;
  customerLock: RawBuilder<unknown>;
  timeZone: string;
  toFee: (fee: RawBuilder<number>) => RawBuilder<number>;
  toSavedEntries: (entries: TEntry[]) => TEntry[];
  toCreatedAt: (now: Date) => RawBuilder<Date>;
  toHashedPassword: (password: string) => string;
  customerMissing: TDomainErrorOptions;
  afterWrites: (trx: TTrx) => Promise<unknown>;
  onOverLimit: (error: DomainError, trx: TTrx) => Promise<unknown>;
  toResponse: (result: TChargeResult) => TChargeResult;
};
type TToyOptions = {
  hashPassword: (password: string) => Promise<string>;
  charge?: Partial<TChargeSteps>;
  supplierLock?: RawBuilder<unknown>;
  tagOrder?: RawBuilder<unknown>;
  toTags?: (tags: TTag[]) => TJson;
};

const MAX_BALANCE = 50_000;
const FOR_UPDATE = sql`for update`;
const NO_LOCK = sql``;

const CUSTOMER_MISSING: TDomainErrorOptions = { statusCode: 404, code: "not_found", message: "Customer not found." };

const CORRECT_CHARGE: TChargeSteps = {
  permission: "expenses.manage",
  toArgs: (args) => args,
  argsSchema: toyChargeArgs,
  customerLock: FOR_UPDATE,
  timeZone: "Asia/Manila",
  toFee: (fee) => sql`floor(${fee} + 0.5)`,
  toSavedEntries: (entries) => entries,
  toCreatedAt: (now) => sql`${now}::timestamptz`,
  toHashedPassword: (password) => password,
  customerMissing: CUSTOMER_MISSING,
  afterWrites: async () => {},
  onOverLimit: async (error) => {
    throw error;
  },
  toResponse: (result) => result,
};

const swapIds = ([first, second, ...others]: TEntry[]) => (first && second ? [{ ...first, id: second.id }, { ...second, id: first.id }, ...others] : []);

const roundAmountInPlace = (args: TJsonObject) => {
  if (isJsonObject(args.body) && typeof args.body.amount === "number") {
    args.body.amount = Math.round(args.body.amount);
  }

  return args;
};

export const CHARGE_FAULTS = {
  wrongValue: { toResponse: (result) => ({ ...result, balance: result.balance + 1 }) },
  wrongOrder: { toResponse: (result) => ({ ...result, entries: result.entries.toReversed() }) },
  missingRow: { toSavedEntries: (entries) => entries.slice(0, 1) },
  extraRow: { toSavedEntries: (entries) => [...entries, { id: randomUUID(), note: "extra", amount: 1 }] },
  wrongErrorCode: { customerMissing: { ...CUSTOMER_MISSING, code: "reference.not_found" } },
  wrongErrorMessage: { customerMissing: { ...CUSTOMER_MISSING, message: "No such customer." } },
  missingPermissionCheck: { permission: undefined },
  wrongPermission: { permission: "expenses.view" },
  changedArguments: { toArgs: roundAmountInPlace },
  missingLimit: { argsSchema: z.object({ body: toyChargeArgs.shape.body.extend({ amount: z.int() }) }) },
  missingLock: { customerLock: NO_LOCK },
  weakerLock: { customerLock: sql`for share` },
  extraLock: { afterWrites: (trx) => sql`select from public.suppliers where id = ${OTHER_SUPPLIER_ID} for update`.execute(trx) },
  swallowedError: { onOverLimit: async () => null },
  sessionLock: { afterWrites: (trx) => sql`select pg_advisory_lock(7)`.execute(trx) },
  swallowedDatabaseError: { afterWrites: (trx) => Promise.allSettled([sql`select 1 / 0`.execute(trx)]) },
  halfToEven: { toFee: (fee) => sql`round((${fee})::float8)` },
  cutFee: { toFee: (fee) => sql`trunc(${fee})` },
  utcDay: { timeZone: "UTC" },
  localDay: { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone },
  thrownText: { afterWrites: () => Promise.reject("not an error") },
  swappedIds: { toResponse: (result) => ({ ...result, entries: swapIds(result.entries) }) },
  transactionTime: { toCreatedAt: () => sql`now()` },
  wrongPassword: { toHashedPassword: (password) => `${password}!` },
} satisfies Record<string, Partial<TChargeSteps>>;

export const toStrayWrite = (serverUrl: string): Partial<TChargeSteps> => ({
  onOverLimit: async (error, trx) => {
    await writeOnSecondConnection({ trx, serverUrl });

    throw error;
  },
});

const createCharge = ({ hashPassword, charge = {} }: TToyOptions): TParityHandler => {
  const steps = { ...CORRECT_CHARGE, ...charge };

  const run = async (call: TParityCall) => {
    const { args, actorId, now, trx } = call;

    if (steps.permission != null) {
      await requirePermission(call, steps.permission);
    }

    const parsed = steps.argsSchema.safeParse(steps.toArgs(args));

    if (!parsed.success) {
      const [, ...path] = parsed.error.issues[0]?.path ?? [];

      throw new DomainError({ statusCode: 400, code: "validation", message: "Some fields are invalid.", details: { field: path.join(".") || "body" } });
    }

    const { customerId, amount, ratePercent, password } = parsed.data.body;
    const exactFee = sql<number>`${amount}::numeric * ${ratePercent}::numeric / 100`;

    const { fee, day } = await trx
      .selectNoFrom([
        sql<number>`(${steps.toFee(exactFee)})::integer`.as("fee"),
        sql<string>`(${now}::timestamptz at time zone ${steps.timeZone})::date`.as("day"),
      ])
      .executeTakeFirstOrThrow();

    const { rows: customers } = await sql<{ balance: number }>`
      select coalesce(credit_limit, 0) as balance from public.customers where id = ${customerId} ${steps.customerLock}
    `.execute(trx);

    const [customer] = customers;

    if (!customer) {
      throw new DomainError(steps.customerMissing);
    }

    const balance = customer.balance + amount + fee;
    await sql`update public.customers set credit_limit = ${balance} where id = ${customerId}`.execute(trx);

    if (balance > MAX_BALANCE) {
      const overLimit = new DomainError({
        statusCode: 422,
        code: "credit.over_limit",
        message: "This would put the customer over their credit limit.",
      });

      return steps.onOverLimit(overLimit, trx);
    }

    const entries = [
      { id: randomUUID(), note: "charge", amount },
      { id: randomUUID(), note: "fee", amount: fee },
    ];

    for (const entry of steps.toSavedEntries(entries)) {
      await sql`
        insert into public.expenses (id, created_at, category_id, amount, date, paid_by, source, note)
        select ${entry.id}, ${steps.toCreatedAt(now)}, id, ${entry.amount}, ${day}, ${actorId}, 'owner', ${entry.note}
        from public.expense_categories where name = 'Toy category'
      `.execute(trx);
    }

    const hash = await hashPassword(steps.toHashedPassword(password));
    await sql`update public.employee_credentials set password_hash = ${hash} where employee_id = ${actorId}`.execute(trx);
    await steps.afterWrites(trx);

    return steps.toResponse({ balance, day, entries });
  };

  return { kind: "write", run };
};

const createRemove = ({ supplierLock = FOR_UPDATE }: TToyOptions): TParityHandler => ({
  kind: "write",
  run: async (call) => {
    const { args, trx } = call;
    await requirePermission(call, "inventory.manage");
    const { success, data: id } = z.uuid().nullable().safeParse(args.id);

    if (!success) {
      throw new DomainError({ statusCode: 400, code: "validation", message: "The request is invalid." });
    }

    const { rows } = await sql`select id from public.suppliers where id = ${id} ${supplierLock}`.execute(trx);

    if (rows.length === 0) {
      throw new DomainError({ statusCode: 404, code: "not_found", message: "Supplier not found." });
    }

    await sql`delete from public.suppliers where id = ${id}`.execute(trx);
  },
});

const createListTied = ({ tagOrder = sql`created_at, id`, toTags = (tags) => tags }: TToyOptions): TParityHandler => ({
  kind: "write",
  run: async (call) => {
    const { now, trx } = call;
    await requirePermission(call, "inventory.manage");

    const { rows } = await sql<TTag>`
      with added as (
        insert into public.receipt_tags (created_at, name)
        values (${now}::timestamptz - interval '1 day', 'Toy older'), (${now}, 'Toy tied one'), (${now}, 'Toy tied two')
        returning id, created_at, name
      )
      select id, name from added order by ${tagOrder}
    `.execute(trx);

    return toTags(rows);
  },
});

export const MISSING_SUPPLIER_LOCK = { supplierLock: NO_LOCK };
export const NEWEST_TAG_FIRST = { tagOrder: sql`created_at desc, id` };
export const WRONG_TAG_NAME = {
  toTags: (tags) => tags.map((tag) => (tag.name === "Toy tied one" ? { ...tag, name: "Toy older" } : tag)),
} satisfies Partial<TToyOptions>;
export const EXTRA_TAG_FIELD = {
  toTags: (tags) => tags.map((tag) => (tag.name === "Toy older" ? { ...tag, extra: true } : tag)),
} satisfies Partial<TToyOptions>;

export const createToyTarget = (options: TToyOptions): TParityTarget =>
  new Map([
    ["toy_charge", createCharge(options)],
    ["toy_remove", createRemove(options)],
    ["toy_list_tied", createListTied(options)],
  ]);
