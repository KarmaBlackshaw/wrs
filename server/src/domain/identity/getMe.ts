import type { TMe } from "@wrs/contract/auth";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { DomainError } from "../../lib/errors/domainError.ts";

export const getMe = ({ actor }: TCtx): TMe => {
  const { isActive, ...me } = actor;

  if (!isActive) {
    throw new DomainError({ statusCode: 403, code: "auth.inactive", message: "This account is inactive." });
  }

  return me;
};
