import type { TPerformedCall } from "./types.ts";

export const readInternalFailure = ({ outcome, failure }: Pick<TPerformedCall, "outcome" | "failure">) =>
  outcome.kind === "error" && outcome.body.code === "internal" ? (failure ?? outcome.body.message) : undefined;
