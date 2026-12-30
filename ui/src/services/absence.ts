import type { TAbsenceCreate, TAbsencePreviewBody } from "@wrs/contract/employee";

import { callRpc } from "@/lib/api/callRpc";

export function previewAbsence(body: TAbsencePreviewBody) {
  return callRpc("preview_absence", { body });
}

export function createAbsence(body: TAbsenceCreate) {
  return callRpc("create_absence", { body });
}
