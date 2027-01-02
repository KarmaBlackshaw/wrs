import { randomUUID } from "node:crypto";
import type { TPaymentMethod } from "@wrs/contract/payment";
import type { TPaymentType } from "@wrs/contract/sale";
import { insertDepositEntry } from "./insertDepositEntry.ts";
import { insertExpense } from "./insertExpense.ts";
import { insertPayment } from "./insertPayment.ts";
import { insertSessionSale } from "./insertSessionSale.ts";
import { insertTrip } from "./insertTrip.ts";
import { insertVoidRefund } from "./insertVoidRefund.ts";
import type { TReportDesk } from "./openReportDesk.ts";

type TDrawerParts = {
  sales?: readonly { amount: number; paymentType: TPaymentType }[];
  payments?: readonly { amount: number; method: TPaymentMethod }[];
  deposits?: readonly number[];
  remittances?: readonly number[];
  expenses?: readonly number[];
  depositRefunds?: readonly number[];
  voidRefunds?: readonly number[];
};

type TInsertDrawerPartsOptions = { desk: Pick<TReportDesk, "db" | "ids">; sessionId: string; createdAt: string; parts: TDrawerParts };

export const insertDrawerParts = async ({ desk, sessionId, createdAt, parts }: TInsertDrawerPartsOptions) => {
  const { db, ids } = desk;
  const inDrawer = { db, customerId: ids.customer, drawerSessionId: sessionId };

  for (const { amount, paymentType } of parts.sales ?? []) {
    await insertSessionSale({ db, sessionId, amount, paymentType, createdAt });
  }

  for (const { amount, method } of parts.payments ?? []) {
    await insertPayment({ ...inDrawer, amount, method, createdAt, source: "drawer" });
  }

  for (const amount of parts.deposits ?? []) {
    await insertDepositEntry({ ...inDrawer, amount, method: "cash" });
  }

  for (const amount of parts.remittances ?? []) {
    await insertTrip({ db, riderId: ids.rico, status: "returned", loadedAt: createdAt, cashRemitted: amount, drawerSessionId: sessionId });
  }

  for (const amount of parts.expenses ?? []) {
    const date = createdAt.slice(0, 10);

    await insertExpense({
      db,
      id: randomUUID(),
      categoryId: ids.category,
      paidBy: ids.cora,
      amount,
      source: "drawer",
      drawerSessionId: sessionId,
      date,
    });
  }

  for (const amount of parts.depositRefunds ?? []) {
    await insertDepositEntry({ ...inDrawer, amount, kind: "refunded", method: "cash" });
  }

  for (const amount of parts.voidRefunds ?? []) {
    await insertVoidRefund({ db, sessionId, createdBy: ids.cora, amount, createdAt });
  }
};
