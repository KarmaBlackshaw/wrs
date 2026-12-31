import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import { describe, expect, test } from "vitest";

const SERVER_DIR = fileURLToPath(new URL("../../..", import.meta.url));

const toWrite = (method: string) => `export const write = (db: { ${method}: (table: string) => void }) => {\n  db.${method}("sessions");\n};\n`;

describe("the lint rule for the auth tables", () => {
  test.each(["insertInto", "updateTable", "deleteFrom", "mergeInto"])("refuses %s outside src/domain/auth", { timeout: 30_000 }, async (method) => {
    const eslint = new ESLint({ cwd: SERVER_DIR });

    const [result] = await eslint.lintText(toWrite(method), { filePath: "src/routes/auth.ts" });

    expect(result?.messages.map(({ ruleId }) => ruleId)).toEqual(["no-restricted-syntax"]);
  });
});
