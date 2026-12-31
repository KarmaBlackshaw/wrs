import type { TCaseRun, TParityCase } from "../types.ts";

export const toUnhandledRun = ({ parityCase, message }: { parityCase: TParityCase; message: string }): TCaseRun => ({
  parityCase,
  result: { parityCase, verdict: "unhandled", differences: [], notes: [message] },
});
