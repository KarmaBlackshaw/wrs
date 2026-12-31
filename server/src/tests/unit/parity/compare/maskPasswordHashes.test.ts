import { describe, expect, test } from "vitest";
import { maskPasswordHashes } from "../../../parity/compare/maskPasswordHashes.ts";
import type { TCells } from "../../../parity/types.ts";

const DIGEST = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0";
const HASH = `$2a$06$${DIGEST}`;
const ARGS = { id: "e1", body: { username: "ana", password: "s3cret", tags: ["x", 5, null] } };

const maskCell = async ({ before = null, hash, password = "s3cret" }: { before?: TCells | null; hash: string; password?: string }) => {
  const asked: { text: string; hash: string }[] = [];
  const row = { table: "public.employee_credentials", key: "e1", before, after: { password_hash: hash } };

  const rows = await maskPasswordHashes({
    rows: [row],
    args: ARGS,
    isPasswordMatch: async (candidate) => {
      asked.push(candidate);

      return candidate.text === password;
    },
  });

  return { cell: rows[0]?.after?.password_hash, asked };
};

describe("maskPasswordHashes", () => {
  test("names the argument a new hash was made from", async () => {
    const { cell } = await maskCell({ hash: HASH });

    expect(cell).toBe("<password args.body.password>");
  });

  test("names another argument when the hash is of the wrong text", async () => {
    const { cell } = await maskCell({ hash: HASH, password: "ana" });

    expect(cell).toBe("<password args.body.username>");
  });

  test("says when no argument matches, after asking about every string", async () => {
    const { cell, asked } = await maskCell({ hash: HASH, password: "other" });

    expect(cell).toBe("<unknown hash>");
    expect(asked.map(({ text }) => text)).toStrictEqual(["e1", "ana", "s3cret", "x"]);
  });

  test("asks about $2b$ as $2a$, which pgcrypto knows", async () => {
    const { asked } = await maskCell({ hash: `$2b$12$${DIGEST}` });

    expect(new Set(asked.map(({ hash }) => hash))).toStrictEqual(new Set([`$2a$12$${DIGEST}`]));
  });

  test("keeps an unchanged hash and masks a changed one", async () => {
    const unchanged = await maskCell({ before: { password_hash: HASH }, hash: HASH });
    const changed = await maskCell({ before: { password_hash: `$2a$06$${DIGEST.toLowerCase()}` }, hash: HASH });

    expect(unchanged).toStrictEqual({ cell: HASH, asked: [] });
    expect(changed.cell).toBe("<password args.body.password>");
  });

  test.each(["s3cret", `$2a$06$${DIGEST}x`, `$1$06$${DIGEST}`])("keeps a cell that is no bcrypt hash: %s", async (hash) => {
    const { cell } = await maskCell({ hash });

    expect(cell).toBe(hash);
  });
});
