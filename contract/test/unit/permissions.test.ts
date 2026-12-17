import { describe, expect, it } from "vitest";
import { permissionAreaSchema, permissionSchema, type TPermission } from "../../src/permission.ts";
import { PERMISSION_IMPLIES } from "../../src/rules/permissions.ts";

describe("permission catalog", () => {
  it("contains 28 unique permission codes", () => {
    const codes = permissionSchema.options;

    expect(codes).toHaveLength(28);
    expect(new Set(codes).size).toBe(28);
  });

  it("maps every PERMISSION_IMPLIES entry within the catalog to its area view code without cycles", () => {
    const codeSet = new Set<string>(permissionSchema.options);
    const areaSet = new Set<string>(permissionAreaSchema.options);
    const impliesMap = new Map<string, TPermission>();

    for (const [key, implied] of Object.entries(PERMISSION_IMPLIES)) {
      if (implied !== undefined) {
        impliesMap.set(key, implied);
      }
    }

    expect(impliesMap.size).toBe(10);

    for (const [key, implied] of impliesMap.entries()) {
      expect(codeSet.has(key)).toBe(true);
      expect(codeSet.has(implied)).toBe(true);

      const [keyArea] = key.split(".");
      const [impliedArea, impliedAction] = implied.split(".");

      expect(keyArea !== undefined && areaSet.has(keyArea)).toBe(true);
      expect(impliedArea).toBe(keyArea);
      expect(impliedAction?.endsWith("view")).toBe(true);

      const visited = new Set<string>([key]);
      let cursor: string | undefined = implied;

      while (cursor !== undefined) {
        expect(visited.has(cursor)).toBe(false);
        visited.add(cursor);
        cursor = impliesMap.get(cursor);
      }
    }
  });
});
