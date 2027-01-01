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
];
