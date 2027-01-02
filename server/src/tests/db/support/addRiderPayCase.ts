import { randomUUID } from "node:crypto";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { addContainerTrip } from "./addContainerTrip.ts";
import { addPayEmployee } from "./addPayEmployee.ts";
import { insertAbsence } from "./insertAbsence.ts";
import { insertCustomer } from "./insertCustomer.ts";
import { insertDelivery } from "./insertDelivery.ts";
import { insertInstallment } from "./insertInstallment.ts";
import { insertLoan } from "./insertLoan.ts";
import { insertPayLine } from "./insertPayLine.ts";
import { insertPayRun } from "./insertPayRun.ts";
import { insertProduct } from "./insertProduct.ts";
import { insertShortage } from "./insertShortage.ts";
import { insertTrip } from "./insertTrip.ts";

export const addRiderPayCase = async (db: Kysely<TDatabase>) => {
  const productId = randomUUID();
  await insertProduct({ db, id: productId, name: `Pay case ${productId}`, containerType: "round" });

  const riderId = await addPayEmployee({
    db,
    role: "rider",
    plan: { baseRate: 50_001, quota: 2, incentivePerContainer: 700, deductionCapPct: 29, restWeekday: 0 },
  });

  const customerId = randomUUID();
  await insertCustomer({ db, id: customerId });
  const oldTripId = await insertTrip({ db, riderId, loadedAt: "2026-05-25T01:00:00Z", status: "open" });
  await insertDelivery({ db, customerId, tripId: oldTripId, amount: 500, createdAt: "2026-05-25T02:00:00Z" });

  const days = [
    { loadedAt: "2026-06-01T01:00:00Z", qty: 5, amount: 3000 },
    { loadedAt: "2026-06-02T01:00:00Z", qty: 1, amount: 2500 },
    { loadedAt: "2026-06-03T01:00:00Z", qty: 4, amount: 3000 },
  ];

  for (const { loadedAt, qty, amount } of days) {
    const tripId = await addContainerTrip({ db, riderId, loadedAt, productId, qty });
    await insertDelivery({ db, customerId, tripId, amount, createdAt: loadedAt });
  }

  await insertAbsence({ db, id: randomUUID(), employeeId: riderId, from: "2026-06-04", to: "2026-06-04" });

  const previousRunId = await insertPayRun({ db, periodStart: "2026-05-25", periodEnd: "2026-05-31", status: "finalized" });
  await insertPayLine({ db, runId: previousRunId, employeeId: riderId, carriedOver: 1100, creditHeld: 2500, creditRecovered: 500 });

  const advanceId = randomUUID();
  await insertLoan({ db, id: advanceId, employeeId: riderId, type: "advance", method: null, termMonths: null, status: "released" });
  await insertInstallment({ db, loanId: advanceId, seq: 1, principalPart: 2200, interestPart: 100, due: "2026-06-05" });

  const loanId = randomUUID();
  await insertLoan({ db, id: loanId, employeeId: riderId, status: "released" });
  await insertInstallment({ db, loanId, seq: 1, principalPart: 10_000, interestPart: 700, due: "2026-06-07" });
  await insertInstallment({ db, loanId, seq: 2, principalPart: 5000, due: "2026-07-07" });

  const shortageId = await insertShortage({ db, employeeId: riderId, cash: 4900, createdAt: "2026-06-02T04:00:00Z" });

  const deductions = [
    { kind: "carry_over", amount: 1100, refId: null, note: "From previous run" },
    { kind: "advance", amount: 2300, refId: advanceId, note: "Advance" },
    { kind: "loan", amount: 10_700, refId: loanId, note: "Installment 1 of 2" },
    { kind: "shortage", amount: 4900, refId: shortageId, note: "Trip · 2 Jun" },
    { kind: "credit", amount: 7000, refId: null, note: "Unpaid rider credit" },
  ];

  return { riderId, loanId, advanceId, shortageId, previousRunId, deductions };
};
