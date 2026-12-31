-- Reads the second permission only for another employee, so a call for your own payslip never shows what it decides.
create function api.toy_payslip(id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.require_permission('sales.view');
begin
  if toy_payslip.id <> actor.id then
    perform app.require_permission('payroll.view');
  end if;
end;
$$;

revoke execute on function api.toy_payslip(uuid) from public, anon;
grant execute on function api.toy_payslip(uuid) to authenticated;
