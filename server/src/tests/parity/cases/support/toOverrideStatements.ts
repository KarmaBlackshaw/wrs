export const toOverrideStatements = ({ employeeId, effect, codes }: { employeeId: string; effect: "grant" | "remove"; codes: readonly string[] }) =>
  codes.map(
    (code) => `insert into public.employee_permission_overrides (employee_id, permission, effect) values ('${employeeId}', '${code}', '${effect}')
      on conflict (employee_id, permission) do update set effect = excluded.effect`
  );
