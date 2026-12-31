import type { TErrorCode } from "@wrs/contract/common";
import { ERROR_CODES } from "@wrs/contract/rules/errorCodes";
import type { TOldObject, TRaiseSite } from "../types.ts";
import { blankSql } from "./blankSql.ts";
import { isColumnWritten } from "./isColumnWritten.ts";
import { readCallArguments } from "./readCallArguments.ts";
import { toFollowedText } from "./toFollowedText.ts";

export type TErrorSites = { codes: TErrorCode[]; unreadableSites: string[]; raiseSites: TRaiseSite[] };

export const RAISING_FUNCTIONS = [
  { name: "app.raise_error", codeIndex: 1 },
  { name: "app.violation", codeIndex: 0 },
];

const NATIVE_CODES: Partial<Record<string, TErrorCode>> = {
  "22001": "validation",
  "22007": "validation",
  "22008": "validation",
  "22023": "validation",
  "22P02": "validation",
  "23502": "validation",
  "23503": "reference.not_found",
  "23505": "conflict",
  "23514": "validation",
  "42501": "auth.role_forbidden",
};

const UNIQUE_COLUMNS: readonly { table: string; column: string; code: TErrorCode }[] = [
  { table: "public.employees", column: "username", code: "employee.duplicate_username" },
  { table: "public.expense_categories", column: "name", code: "expense_category.duplicate_name" },
  { table: "public.receipt_businesses", column: "name", code: "receipt.duplicate_name" },
  { table: "public.receipt_categories", column: "name", code: "receipt.duplicate_name" },
  { table: "public.receipt_tags", column: "name", code: "receipt.duplicate_name" },
];

const LITERAL_PATTERN = /^'((?:[^']|'')*)'(?:\s*::\s*text)?$/;
const RAISE_PATTERN = /\braise\b([^;]*)/gi;
const QUIET_LEVEL_PATTERN = /^(?:notice|warning|debug|info|log)\b/i;
const ERRCODE_PATTERN = /\berrcode\s*:?=\s*'([^']*)'/i;

const readLiteral = (argument = "") => LITERAL_PATTERN.exec(argument)?.[1]?.replaceAll("''", "'");

const toErrorCode = (text: string) => ERROR_CODES.find((code) => code === text);

export const readObjectCodes = (object: TOldObject): TErrorSites => {
  const { code, withLiterals, literals } = blankSql(toFollowedText(object));
  const codes: TErrorCode[] = [];
  const unreadableSites: string[] = [];
  const raiseSites: TRaiseSite[] = [];

  const dottedCodes = literals.flatMap((literal) => {
    const known = toErrorCode(literal.slice(1, -1));

    return known?.includes(".") ? [known] : [];
  });

  for (const { name, codeIndex } of RAISING_FUNCTIONS) {
    for (const callArguments of readCallArguments({ code, withLiterals, name })) {
      const literal = readLiteral(callArguments[codeIndex]);
      const message = readLiteral(callArguments[codeIndex + 1]);
      const known = literal == null ? undefined : toErrorCode(literal);

      if (literal != null && !known) {
        throw new Error(`${object.name} raises ${literal}, which is not in ERROR_CODES`);
      }

      const found = known ? [known] : dottedCodes;
      codes.push(...found);

      if (known && message != null) {
        raiseSites.push({ code: known, message });
      }

      if (found.length === 0) {
        unreadableSites.push(`${object.name}: ${name}(${callArguments.join(", ")})`);
      }
    }
  }

  for (const match of code.matchAll(RAISE_PATTERN)) {
    const statement = withLiterals.slice(match.index, match.index + match[0].length);
    const detail = (match[1] ?? "").trim();

    if (detail === "" || QUIET_LEVEL_PATTERN.test(detail)) {
      continue;
    }

    const native = NATIVE_CODES[ERRCODE_PATTERN.exec(statement)?.[1] ?? ""];

    if (native) {
      codes.push(native);
    } else {
      unreadableSites.push(`${object.name}: ${statement.replace(/\s+/g, " ").trim()}`);
    }
  }

  const uniqueCodes = UNIQUE_COLUMNS.filter(({ table, column }) => isColumnWritten({ code, table, column })).map((unique) => unique.code);

  return { codes: [...codes, ...uniqueCodes], unreadableSites, raiseSites };
};
