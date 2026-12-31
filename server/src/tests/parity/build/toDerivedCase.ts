import type { TParityCase } from "../types.ts";

type TCaseChanges = Pick<TParityCase, "name" | "source"> & Partial<Pick<TParityCase, "args" | "actorId" | "workspace" | "now" | "setup" | "permission">>;

export const toDerivedCase = (base: TParityCase, changes: TCaseChanges): TParityCase => {
  const { recording, ...kept } = base;
  const setup = [...(base.setup ?? []), ...(changes.setup ?? [])];

  return { ...kept, ...changes, setup: setup.length > 0 ? setup : undefined };
};
