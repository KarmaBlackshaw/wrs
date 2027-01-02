import { voidRefTypeSchema, type TVoid } from "@wrs/contract/void";
import type { selectVoids } from "./selectVoids.ts";

type TVoidRow = Awaited<ReturnType<ReturnType<typeof selectVoids>["executeTakeFirstOrThrow"]>>;

export const toVoid = ({ refType: storedRefType, lines, customerName, decidedAt, createdAt, updatedAt, ...row }: TVoidRow): TVoid => {
  const refType = voidRefTypeSchema.parse(storedRefType);
  const name = refType === "walk_in_sale" ? (customerName ?? "Walk-in") : customerName;
  const detail = refType === "payment" ? "payment" : lines.map(({ qty, productName }) => `${qty}× ${productName}`).join(", ");

  return {
    ...row,
    refType,
    summary: name != null && detail !== "" ? `${name} · ${detail}` : "",
    decidedAt: decidedAt?.toISOString() ?? null,
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
  };
};
