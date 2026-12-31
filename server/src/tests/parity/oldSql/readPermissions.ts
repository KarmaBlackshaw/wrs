import { z } from "zod";
import type { TOldObject, TPermissionFacts } from "../types.ts";
import { blankSql } from "./blankSql.ts";
import { readCallArguments } from "./readCallArguments.ts";
import { readRows } from "./readRows.ts";
import { toFollowedText } from "./toFollowedText.ts";

const PERMISSION_TABLE = "public.permissions";

const CHECKS = [
  { name: "app.require_permission", firstCodeIndex: 0, isCallerCheck: true },
  { name: "app.has_permission", firstCodeIndex: 0, isCallerCheck: true },
  { name: "app.employee_has_permission", firstCodeIndex: 1, isCallerCheck: false },
];

const LITERAL_PATTERN = /'([^']*)'/g;
const LIST_SYNTAX_PATTERN = /^(?:variadic\b|array\b|text\b|[\s,:[\]])*$/i;
const COLUMN_PATTERN = /^variadic\s+\w+\s*\.\s*(\w+)$/i;

const permissionSchema = z.object({ code: z.string(), workspace: z.string() });
const codesSchema = z.array(z.string());

export const readPermissions = ({ closure, objects }: { closure: readonly TOldObject[]; objects: readonly TOldObject[] }): TPermissionFacts => {
  const known = readRows(objects).flatMap(({ name, cells }) => (name === PERMISSION_TABLE ? [permissionSchema.parse(cells)] : []));
  const reachedRows = readRows(closure);
  const checkedCodes = new Set<string>();
  const unreadablePermissions: TPermissionFacts["unreadablePermissions"] = [];

  const readArgument = (argument: string) => {
    if (LIST_SYNTAX_PATTERN.test(argument.replace(LITERAL_PATTERN, ""))) {
      return [...argument.matchAll(LITERAL_PATTERN)].flatMap(([, code]) => code ?? []);
    }

    const column = COLUMN_PATTERN.exec(argument)?.[1] ?? "";

    return reachedRows.flatMap(({ cells }) => codesSchema.safeParse(cells[column]).data ?? []);
  };

  for (const object of closure.filter(({ kind }) => kind === "function")) {
    const { code, withLiterals, literals } = blankSql(toFollowedText(object));

    // Some checks compare a code with a list of permissions and call no function, so every literal that is a permission counts.
    for (const literal of literals) {
      checkedCodes.add(literal.slice(1, -1));
    }

    for (const { name, firstCodeIndex, isCallerCheck } of CHECKS) {
      for (const callArguments of readCallArguments({ code, withLiterals, name })) {
        const codes = callArguments.slice(firstCodeIndex).map(readArgument);
        const unknown = codes.flat().find((candidate) => !known.some((permission) => permission.code === candidate));

        if (unknown != null) {
          throw new Error(`${object.name} checks ${unknown}, which is not in ${PERMISSION_TABLE}`);
        }

        if (codes.length === 0 || codes.some((found) => found.length === 0)) {
          unreadablePermissions.push({ site: `${object.name}: ${name}(${callArguments.join(", ")})`, isCallerCheck });
        }

        codes.flat().forEach((found) => checkedCodes.add(found));
      }
    }
  }

  return { permissions: known.filter(({ code }) => checkedCodes.has(code)), unreadablePermissions };
};
