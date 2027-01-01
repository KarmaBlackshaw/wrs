import { expenseCreateSchema } from "@wrs/contract/expense";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { roleForbidden } from "../../lib/errors/roleForbidden.ts";
import type { TReadBody } from "../../lib/validation/toBodyReader.ts";
import { lockOpenDrawer } from "../drawer/lockOpenDrawer.ts";
import { readExpense } from "./readExpense.ts";
import { recordExpense } from "./recordExpense.ts";

export const createExpense = async (ctx: TCtx, { readBody }: { readBody: TReadBody }) => {
  const isDrawer = ctx.workspace === "cashier";

  if (!isDrawer && !ctx.can("expenses.manage")) {
    throw roleForbidden();
  }

  const body = readBody(expenseCreateSchema);
  const session = isDrawer ? await lockOpenDrawer(ctx) : undefined;
  const id = await recordExpense(ctx, { body, drawerSessionId: session?.id });

  return readExpense(ctx.trx, id);
};
