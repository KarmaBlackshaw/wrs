import type { TIgnoredKey } from "./types.ts";

export const ignoredKeys: readonly TIgnoredKey[] = [
  {
    fn: "create_consumable",
    path: "body.extra",
    reason:
      "the old SQL never reads it: app.consumable_body takes only the fields it names (supabase/migrations/20261210151103_consumables_meter.sql:57-117), and supabase/tests/database/consumables_meter.test.sql:263 sends it and succeeds",
    closureHash: "76c6db6fccb07d6d2228749c2186bab22768ad20f0e6c0f21e5d800030c4ef87",
  },
  {
    fn: "update_consumable",
    path: "body.foo",
    reason:
      "the old SQL never reads it: app.consumable_body takes only the fields it names (supabase/migrations/20261210151103_consumables_meter.sql:57-117), and supabase/tests/database/consumables_meter.test.sql:315 sends it and changes nothing",
    closureHash: "5844bc029aa44b05170b89f72b2f1b419bae4dbdf3db8884f24916c54c9f23f5",
  },
  {
    fn: "create_stock_entry",
    path: "body.counted",
    when: { path: "body.kind", value: "restock" },
    reason:
      "a restock never reads it: app.create_stock_entry reads counted only for a stock_take (supabase/migrations/20261210151103_consumables_meter.sql:373-375), and supabase/tests/database/consumables_meter.test.sql:379 sends it and only qty counts",
    closureHash: "19b009d0d22da81ac08bf2160f9a8be2c0841b0d3d5b2eb4423dbe35d4cc5380",
  },
  {
    fn: "update_customer",
    path: "body.id",
    reason:
      "the old SQL never reads it on an update: app.customer_input takes it only for a new customer (supabase/migrations/20261210085758_customers_write.sql:24-57), and supabase/tests/database/customers_write.test.sql:702 sends it and only the address changes",
    closureHash: "4411109c6be45cc39f4b8db78bc8ceae2b5bb3a6838a1b0a78ad800add838f76",
  },
  {
    fn: "update_customer",
    path: "body.allowDuplicateName",
    reason:
      "the old SQL never reads it on an update: app.customer_input takes it only for a new customer (supabase/migrations/20261210085758_customers_write.sql:53-64), and supabase/tests/database/customers_write.test.sql:702 sends it and only the address changes",
    closureHash: "4411109c6be45cc39f4b8db78bc8ceae2b5bb3a6838a1b0a78ad800add838f76",
  },
  {
    fn: "update_expense",
    path: "body.foo",
    reason:
      "the old SQL never reads it: app.expense_input reads only the keys it names (supabase/migrations/20261210151106_expenses.sql:48-114), and supabase/tests/database/expenses.test.sql:428 sends it and succeeds",
    closureHash: "181aaa6af73f8976375401bc86139110bd38a02a669745b9cbad9eb1f1d215bf",
  },
  {
    fn: "create_walk_in_sale",
    path: "body.depositMethod",
    reason:
      "the old SQL never reads it on a save: app.record_sale removes it before app.prepare_sale (supabase/migrations/20261210085811_walk_in_sale.sql:359), and supabase/tests/database/walk_in_sale.test.sql:443-444 sends a bogus one and the sale is saved",
    closureHash: "25e7437b4d2a781f138c8eee9cfce47825d679f0bc43abcfde8605b91f98fc91",
  },
];
