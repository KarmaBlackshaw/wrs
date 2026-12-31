import type { TWorkspace } from "@wrs/contract/auth";
import { describe, expect, test } from "vitest";
import { toWorkspaces } from "../../../../domain/access/toWorkspaces.ts";

describe("toWorkspaces", () => {
  test.each<{ held: TWorkspace[]; expected: TWorkspace[] }>([
    { held: ["rider", "cashier", "owner", "cashier"], expected: ["owner", "cashier", "rider"] },
    { held: ["staff", "cashier"], expected: ["cashier"] },
    { held: ["staff", "rider", "owner"], expected: ["owner", "rider", "staff"] },
    { held: ["staff"], expected: ["staff"] },
    { held: [], expected: [] },
  ])("turns $held into $expected", ({ held, expected }) => {
    expect(toWorkspaces(held)).toStrictEqual(expected);
  });
});
