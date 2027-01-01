import { rpcContract, type TPortedRpcName } from "@wrs/contract/rpc/index";
import { getLoanSchedule } from "../domain/loan/getLoanSchedule.ts";
import { listLoans } from "../domain/loan/listLoans.ts";
import { rejectLoan } from "../domain/loan/rejectLoan.ts";
import { releaseLoan } from "../domain/loan/releaseLoan.ts";
import { requestLoan } from "../domain/loan/requestLoan.ts";
import { defineRpc, type TRpcEntry } from "./defineRpc.ts";

export const loanRpc = {
  request_loan: defineRpc(rpcContract.request_loan, {
    access: { kind: "activeEmployee", reason: "Every employee can ask for a loan for themselves." },
    handle: requestLoan,
  }),
  list_loans: defineRpc(rpcContract.list_loans, {
    access: { kind: "anyOf", permissions: ["payroll.view"] },
    handle: listLoans,
  }),
  get_loan_schedule: defineRpc(rpcContract.get_loan_schedule, {
    access: { kind: "activeEmployee", reason: "All employees read their own loans; getLoanSchedule checks payroll.view for the others." },
    handle: getLoanSchedule,
  }),
  reject_loan: defineRpc(rpcContract.reject_loan, {
    access: { kind: "anyOf", permissions: ["payroll.manage"] },
    handle: rejectLoan,
  }),
  release_loan: defineRpc(rpcContract.release_loan, {
    access: { kind: "anyOf", permissions: ["payroll.manage"] },
    handle: releaseLoan,
  }),
} satisfies Partial<Record<TPortedRpcName, TRpcEntry>>;
