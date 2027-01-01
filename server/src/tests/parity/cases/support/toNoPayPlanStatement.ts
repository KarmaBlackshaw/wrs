export const toNoPayPlanStatement = (employeeId: string) => `delete from public.pay_plans where employee_id = '${employeeId}'`;
