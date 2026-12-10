import type { TMeterReadingBody, TMeterReadingListQuery } from "@wrs/contract/maintenance";

import { supabase, unwrap } from "@/lib/supabase";

export function listMeterReadings(query: TMeterReadingListQuery, signal?: AbortSignal) {
  return unwrap(supabase.rpc("list_meter_readings", { query }), signal);
}

export function createMeterReading(body: TMeterReadingBody) {
  return unwrap(supabase.rpc("create_meter_reading", { body }));
}
