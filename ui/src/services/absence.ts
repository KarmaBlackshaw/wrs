import type { TAbsenceCreate, TAbsencePreviewBody } from "@wrs/contract/employee";

import { supabase, unwrap } from "@/lib/supabase";

export function previewAbsence(body: TAbsencePreviewBody) {
  return unwrap(supabase.rpc("preview_absence", { body }));
}

export function createAbsence(body: TAbsenceCreate) {
  return unwrap(supabase.rpc("create_absence", { body }));
}
