import { containerTypeCodeSchema, type TContainerTypeUpdate } from "@wrs/contract/container";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { DomainError } from "../../lib/errors/domainError.ts";

export const updateContainerType = async ({ trx }: TCtx, { code, readBody }: { code: unknown; readBody: () => TContainerTypeUpdate }) => {
  const parsed = containerTypeCodeSchema.safeParse(code);

  if (!parsed.success) {
    throw new DomainError({ statusCode: 400, code: "validation", message: "Some fields are invalid.", details: { field: "code" } });
  }

  const { depositAmount } = readBody();
  const locked = await trx.selectFrom("container_types").select("code").where("code", "=", parsed.data).forUpdate().executeTakeFirst();

  if (!locked) {
    throw new DomainError({ statusCode: 404, code: "not_found", message: `Container type ${parsed.data} does not exist.` });
  }

  const updated = await trx
    .updateTable("container_types")
    .set({ deposit_amount: depositAmount })
    .where("code", "=", locked.code)
    .returning(["code", "deliverable", "deposit_amount as depositAmount"])
    .executeTakeFirstOrThrow();

  return updated;
};
