import type { TJson, TWrittenCase } from "../../types.ts";
import { AS_OWNER } from "./asOwner.ts";
import { REPORT_SHELF } from "./reportShelf.ts";

type TReportCaseSetup = {
  name: string;
  slug: string | null;
  query?: TJson;
  setup: readonly string[];
  now?: string;
  actor?: typeof AS_OWNER;
};

export const toReportCase = ({ name, slug, query, setup, now = "2026-06-15T04:00:00.000Z", actor = AS_OWNER }: TReportCaseSetup): TWrittenCase => ({
  name: `${slug}: ${name}`,
  args: query === undefined ? { slug } : { slug, query },
  setup: [...REPORT_SHELF, ...setup],
  now,
  ...actor,
});
