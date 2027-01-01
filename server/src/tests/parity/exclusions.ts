import type { TExclusion } from "./types.ts";

export const exclusions: readonly TExclusion[] = [
  {
    fn: "push_ops",
    caseName: "sync.test.sql push_ops 37",
    reasonKind: "own_trigger",
    reason: "the test's own trigger on client_ops (sync.test.sql:950) raises 23503 here, and a replay does not have that trigger",
  },
  {
    fn: "push_ops",
    caseName: "sync.test.sql push_ops 38",
    reasonKind: "own_trigger",
    reason: "the test's own trigger on client_ops (sync.test.sql:950) raises P0001 here, and a replay does not have that trigger",
  },
  {
    fn: "create_employee",
    caseName: "employees_write.test.sql create_employee 8",
    reasonKind: "orphan_login",
    reason: "the test makes a login account without an employee, which the Node schema cannot hold, so the old side answers 23503 on employees_id_fkey",
    coveredBy: "written: a taken username in another letter case",
  },
];
