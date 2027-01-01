import type { TLabTestListQuery } from "@wrs/contract/water";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { readPage } from "../../lib/lists/readPage.ts";
import { selectLabTests } from "./selectLabTests.ts";
import { toLabTest } from "./toLabTest.ts";

export const listLabTests = async ({ trx, now }: TCtx, { query: { page, pageSize } }: { query: TLabTestListQuery }) => {
  const rows = selectLabTests(trx, now).orderBy("l.date", "desc").orderBy("l.created_at", "desc").orderBy("l.id", "desc");
  const { items, ...paging } = await readPage(trx, { rows, page, pageSize });

  return { ...paging, items: items.map(toLabTest) };
};
