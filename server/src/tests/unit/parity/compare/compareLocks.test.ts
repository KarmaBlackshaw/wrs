import { describe, expect, test } from "vitest";
import { compareLocks } from "../../../parity/compare/compareLocks.ts";
import type { TLock, TLockMode } from "../../../parity/types.ts";

const row = (mode: TLockMode, key = "c1"): TLock => ({ kind: "row", table: "public.customers", key, mode });
const advisory = (mode: string, key = "1:2:1"): TLock => ({ kind: "advisory", key, mode });

describe("compareLocks", () => {
  test("accepts the same locks in any order", () => {
    const locks = [row("update"), row("share", "c2"), advisory("ExclusiveLock")];

    expect(compareLocks({ oracle: locks, node: locks.toReversed() })).toStrictEqual({ differences: [], notes: [] });
  });

  test.each<[TLockMode, TLockMode]>([
    ["update", "no key update"],
    ["no key update", "share"],
    ["share", "key share"],
  ])("fails when %s becomes %s, and only notes the reverse", (strong, weak) => {
    const path = "locks public.customers c1";

    expect(compareLocks({ oracle: [row(strong)], node: [row(weak)] })).toStrictEqual({
      differences: [{ path, oracle: strong, node: weak }],
      notes: [],
    });

    expect(compareLocks({ oracle: [row(weak)], node: [row(strong)] })).toStrictEqual({
      differences: [],
      notes: [`${path}: oracle ${weak}, node ${strong} (stronger)`],
    });
  });

  test("fails on a missing lock, also when another row is locked instead", () => {
    const { differences, notes } = compareLocks({ oracle: [row("key share")], node: [row("update", "c2")] });

    expect(differences).toStrictEqual([{ path: "locks public.customers c1", oracle: "key share", node: "none" }]);
    expect(notes).toStrictEqual(["locks public.customers c2: oracle none, node update (extra)"]);
  });

  test("compares advisory locks by key and mode", () => {
    const path = "locks advisory 1:2:1";

    expect(compareLocks({ oracle: [advisory("ExclusiveLock")], node: [advisory("ExclusiveLock", "1:3:1")] }).differences).toStrictEqual([
      { path, oracle: "ExclusiveLock", node: "none" },
    ]);

    expect(compareLocks({ oracle: [advisory("ExclusiveLock")], node: [advisory("ShareLock")] }).differences).toHaveLength(1);
    expect(compareLocks({ oracle: [advisory("ShareLock")], node: [advisory("ExclusiveLock")] }).differences).toStrictEqual([]);
  });

  test("takes the strongest of several modes on one key", () => {
    const both = [advisory("ExclusiveLock"), advisory("ShareLock")];

    expect(compareLocks({ oracle: both, node: [advisory("ShareLock")] }).differences).toHaveLength(1);
    expect(compareLocks({ oracle: both, node: [advisory("ExclusiveLock")] }).differences).toStrictEqual([]);
  });

  test("stops on a mode it cannot rank", () => {
    expect(() => compareLocks({ oracle: [advisory("RowShareLock")], node: [] })).toThrow('Unknown lock mode "RowShareLock"');
  });
});
