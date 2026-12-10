import type { TReportQuery, TReportSlug } from "@wrs/contract/report";

import { supabase, unwrap } from "@/lib/supabase";

export function listReportSummaries(query: TReportQuery, signal?: AbortSignal) {
  return unwrap(supabase.rpc("list_report_summaries", { query }), signal);
}

export function getReport({ slug, range }: { slug: TReportSlug; range: TReportQuery }, signal?: AbortSignal) {
  return unwrap(supabase.rpc("get_report", { slug, query: range }), signal);
}

export function getReportCsv(slug: TReportSlug, range: { from?: string; to?: string }) {
  return unwrap(supabase.rpc("report_csv", { slug, query: range }));
}

export function listDigestDays(query: TReportQuery, signal?: AbortSignal) {
  return unwrap(supabase.rpc("list_digest_days", { query }), signal);
}
