import type { TWaterReadingBody, TWaterReadingListQuery } from "@wrs/contract/water";

import { callRpc } from "@/lib/api/callRpc";

export function listWaterReadings(query: TWaterReadingListQuery, signal?: AbortSignal) {
  return callRpc("list_water_readings", { query }, { signal });
}

export function createWaterReading(body: TWaterReadingBody) {
  return callRpc("create_water_reading", { body });
}
