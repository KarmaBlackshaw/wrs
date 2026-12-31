import type { TReportQuery, TReportSlug } from "@wrs/contract/report";

import { callRpc } from "@/lib/api/callRpc";

export function listReportSummaries(query: TReportQuery, signal?: AbortSignal) {
  return callRpc("list_report_summaries", { query }, { signal });
}

export function getReport({ slug, range }: { slug: TReportSlug; range: TReportQuery }, signal?: AbortSignal) {
  return callRpc("get_report", { slug, query: range }, { signal });
}

export function getReportCsv(slug: TReportSlug, range: { from?: string; to?: string }) {
  return callRpc("report_csv", { slug, query: range });
}

export function listDigestDays(query: TReportQuery, signal?: AbortSignal) {
  return callRpc("list_digest_days", { query }, { signal });
}
