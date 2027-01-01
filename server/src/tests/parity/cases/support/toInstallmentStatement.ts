import { toLoanId } from "./toLoanId.ts";
import { toSqlText } from "./toSqlText.ts";

type TInstallmentSetup = { loan: number; seq: number; due: string; principalPart: number; interestPart: number; isPaid?: boolean; payRunId?: string };

export const toInstallmentStatement = ({ loan, seq, due, principalPart, interestPart, isPaid = false, payRunId }: TInstallmentSetup) =>
  `insert into public.installments (loan_id, seq, due, principal_part, interest_part, paid, pay_run_id)
    values ('${toLoanId(loan)}', ${seq}, '${due}', ${principalPart}, ${interestPart}, ${isPaid}, ${toSqlText(payRunId)})`;
