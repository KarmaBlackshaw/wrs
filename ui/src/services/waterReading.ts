import type { TWaterReadingBody, TWaterReadingListQuery } from "@wrs/contract/water";

import { supabase, unwrap } from "@/lib/supabase";

export function listWaterReadings(query: TWaterReadingListQuery, signal?: AbortSignal) {
  return unwrap(supabase.rpc("list_water_readings", { query }), signal);
}

export function createWaterReading(body: TWaterReadingBody) {
  return unwrap(supabase.rpc("create_water_reading", { body }));
}
