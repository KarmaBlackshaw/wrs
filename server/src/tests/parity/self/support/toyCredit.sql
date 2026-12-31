-- Takes no lock of its own, so only a written race shows a handler that reads the balance first and writes it later.
create function api.toy_credit(amount integer)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform app.require_permission('receivables.manage');

  update public.customers c set credit_limit = c.credit_limit + toy_credit.amount where c.phone = 'toy phone';
end;
$$;

revoke execute on function api.toy_credit(integer) from public, anon;
grant execute on function api.toy_credit(integer) to authenticated;
