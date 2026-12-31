import type { TPermissionChange } from "../types.ts";

type TPermissionStatementsOptions = Pick<TPermissionChange, "code" | "kept"> & { actorId: string };

const REMOVED_CODES = { "all but": (code: string) => `p.code = '${code}'`, only: () => "p.code not in (select kept.code from kept)" };

export const toPermissionStatements = ({ actorId, code, kept }: TPermissionStatementsOptions) => [
  `delete from public.employee_permission_overrides where employee_id = '${actorId}'`,
  `with recursive kept (code) as (
    select '${code}'
    union
    select p.implies from kept k join public.permissions p on p.code = k.code where p.implies is not null
  )
  insert into public.employee_permission_overrides (employee_id, permission, effect)
  select '${actorId}', p.code, (case when ${REMOVED_CODES[kept](code)} then 'remove' else 'grant' end)::public.permission_effect
  from public.permissions p`,
];
