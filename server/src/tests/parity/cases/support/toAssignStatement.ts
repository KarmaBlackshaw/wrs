export const toAssignStatement = ({ employeeId, roleId }: { employeeId: string; roleId: string }) =>
  `update public.employees set role_id = '${roleId}' where id = '${employeeId}'`;
