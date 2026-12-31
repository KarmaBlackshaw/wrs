import { sql } from "kysely";
import { DomainError } from "../../../../lib/errors/domainError.ts";
import type { TParityCall } from "../../types.ts";

type TAccess = { isActive: boolean; hasWorkspace: boolean; hasPermission: boolean };

export const requirePermission = async ({ actorId, workspace, trx }: TParityCall, permission: string) => {
  const { rows } = await sql<TAccess>`
    with recursive
      given (code) as (
        select rp.permission from public.employees e join public.role_permissions rp on rp.role_id = e.role_id where e.id = ${actorId}
        union
        select o.permission from public.employee_permission_overrides o where o.employee_id = ${actorId} and o.effect = 'grant'
        union
        select p.implies from given g join public.permissions p on p.code = g.code where p.implies is not null
      ),
      removed (code) as (
        select o.permission from public.employee_permission_overrides o where o.employee_id = ${actorId} and o.effect = 'remove'
        union
        select p.code from removed r join public.permissions p on p.implies = r.code
      ),
      held as (
        select p.code, p.workspace::text as workspace
        from public.permissions p
        where p.code in (select code from given) and p.code not in (select code from removed)
      )
    select
      e.active as "isActive",
      exists (
        select from held h
        where h.workspace = ${workspace} and (h.workspace <> 'staff' or not exists (select from held c where c.workspace = 'cashier'))
      ) as "hasWorkspace",
      exists (select from held h where h.code = ${permission}) as "hasPermission"
    from public.employees e
    where e.id = ${actorId}
  `.execute(trx);

  const [access] = rows;

  if (!access?.isActive) {
    throw new DomainError({ statusCode: 401, code: "unauthorized", message: "Your session has expired. Log in again." });
  }

  if (!access.hasWorkspace) {
    throw new DomainError({ statusCode: 403, code: "auth.role_not_held", message: "You don't hold that role." });
  }

  if (!access.hasPermission) {
    throw new DomainError({ statusCode: 403, code: "auth.role_forbidden", message: "Your role can't do this." });
  }
};
