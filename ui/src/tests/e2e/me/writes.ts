import type { TWriteCapture } from "../support/writes.ts";

export const WRITES: TWriteCapture[] = [
  { fixture: "loan/request-advance-washer", user: "washer", fn: "request_loan", args: { body: { type: "advance", principal: 50000 } } },
  { fixture: "loan/over-max-washer", user: "washer", fn: "request_loan", args: { body: { type: "advance", principal: 99999999 } } },
  { fixture: "loan/request-loan-washer", user: "washer", fn: "request_loan", args: { body: { type: "loan", principal: 100000, termMonths: 4 } } },
];
