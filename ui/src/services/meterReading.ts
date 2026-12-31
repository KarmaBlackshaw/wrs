import type { TMeterReadingBody, TMeterReadingListQuery } from "@wrs/contract/maintenance";

import { callRpc } from "@/lib/api/callRpc";

export function listMeterReadings(query: TMeterReadingListQuery, signal?: AbortSignal) {
  return callRpc("list_meter_readings", { query }, { signal });
}

export function createMeterReading(body: TMeterReadingBody) {
  return callRpc("create_meter_reading", { body });
}
