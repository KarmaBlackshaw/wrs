import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { insertExpenseCategory } from "../../support/insertExpenseCategory.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { postRpc } from "../../support/postRpc.ts";

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let cookies: Record<string, string>;

beforeAll(async () => {
  seeded = await openSeededApp();
  const { app, db } = seeded;
  cookies = await logInCookies({ app, username: "owner" });
  await db.deleteFrom("expenses").execute();
  await db.deleteFrom("expense_categories").execute();
  const names = ["Zeta", "Nora", "Icebox", "alpha", "Ñandu", "Ice tubes"];
  await Promise.all(names.map((name) => insertExpenseCategory({ db, id: randomUUID(), name })));
  await insertExpenseCategory({ db, id: randomUUID(), name: "Beta", isActive: false });
});

afterAll(async () => {
  await seeded.close();
});

test("lists every category, also an inactive one, in the order of the language", async () => {
  const response = await postRpc({ app: seeded.app, cookies, fn: "list_expense_categories" });

  const names = response.json().map(({ name }: { name: string }) => name);
  expect(names).toEqual(["alpha", "Beta", "Ice tubes", "Icebox", "Ñandu", "Nora", "Zeta"]);
});
