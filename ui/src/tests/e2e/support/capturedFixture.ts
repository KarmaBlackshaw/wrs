import type { TApiReturns } from "../../../types/database.ts";
import { expect, type TSupabaseMock } from "./test.ts";
import type { TRpc } from "./rpc.ts";

export async function capturedFixture<TFn extends TRpc>(supa: TSupabaseMock, fn: TFn, name: string) {
  const holder: { body?: TApiReturns[TFn] } = {};

  await expect(async () => {
    holder.body = supa.fixture(fn, name);
  }).toPass();

  if (holder.body == null) {
    throw new Error(`no fixture ${name}.json`);
  }

  return holder.body;
}
