import type { TExclusion } from "./types.ts";

export const exclusions: readonly TExclusion[] = [
  {
    fn: "push_ops",
    caseName: "sync.test.sql push_ops 37",
    reason: "the test's own trigger on client_ops (sync.test.sql:950) raises 23503 here, and a replay does not have that trigger",
  },
  {
    fn: "push_ops",
    caseName: "sync.test.sql push_ops 38",
    reason: "the test's own trigger on client_ops (sync.test.sql:950) raises P0001 here, and a replay does not have that trigger",
  },
];
