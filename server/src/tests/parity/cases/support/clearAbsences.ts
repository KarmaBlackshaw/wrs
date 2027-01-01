export const CLEAR_ABSENCES: readonly string[] = [
  "delete from public.coverage_assignments",
  "delete from public.absences",
  "update public.customers set rider_id = null",
];
