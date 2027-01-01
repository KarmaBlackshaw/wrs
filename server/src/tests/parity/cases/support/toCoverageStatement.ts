import { toAbsenceId } from "./toAbsenceId.ts";
import { toCustomerId } from "./toCustomerId.ts";

export const toCoverageStatement = ({ absence, customer, riderId }: { absence: number; customer: number; riderId: string }) =>
  `insert into public.coverage_assignments (absence_id, customer_id, covering_rider_id)
    values ('${toAbsenceId(absence)}', '${toCustomerId(customer)}', '${riderId}')`;
