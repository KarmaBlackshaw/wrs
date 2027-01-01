import type { TProductUpdate } from "@wrs/contract/product";
import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { assertLabelIsFree } from "./assertLabelIsFree.ts";
import { toVariationName } from "./toVariationName.ts";

export const toVariationUpdate = async (
  trx: Transaction<TDatabase>,
  { variation, body }: { variation: { id: string; parentId: string; variationLabel: string }; body: TProductUpdate }
) => {
  const parent = await trx.selectFrom("products").select("name").where("id", "=", variation.parentId).executeTakeFirstOrThrow();
  const variationLabel = body.variationLabel ?? variation.variationLabel;

  if (body.name !== undefined) {
    throw new DomainError({ statusCode: 400, code: "validation", message: "Rename a variation through its label.", details: { field: "name" } });
  }

  const name = toVariationName({ productName: parent.name, label: variationLabel, field: "variationLabel" });
  await assertLabelIsFree(trx, { parentId: variation.parentId, label: variationLabel, field: "variationLabel", exceptId: variation.id });

  return { name, variationLabel };
};
