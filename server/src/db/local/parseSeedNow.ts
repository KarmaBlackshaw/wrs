import { parseArgs } from "node:util";
import { z } from "zod";

const seedNowSchema = z.iso.datetime({ offset: true });

export const parseSeedNow = (args: string[]) => {
  const { values } = parseArgs({ args, strict: true, options: { now: { type: "string" } } });

  if (values.now == null) {
    return undefined;
  }

  const { data, error } = seedNowSchema.safeParse(values.now);

  if (error) {
    throw new Error("--now must be an ISO time, such as 2026-12-15T09:00:00Z");
  }

  return new Date(data);
};
