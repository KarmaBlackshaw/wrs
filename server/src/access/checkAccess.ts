import type { TPermission } from "@wrs/contract/permission";
import type { TCtx } from "../lib/context/makeCtx.ts";
import { DomainError } from "../lib/errors/domainError.ts";
import { sessionExpired } from "../lib/errors/sessionExpired.ts";

export type TAccess =
  | { kind: "signedIn" | "activeEmployee" | "workspace"; reason: string }
  | { kind: "anyOf"; permissions: readonly [TPermission, ...TPermission[]]; inHandler?: string }
  | { kind: "allOf"; permissions: readonly [TPermission, TPermission, ...TPermission[]]; inHandler?: string };

export const checkAccess = (access: TAccess, ctx: Pick<TCtx, "actor" | "workspace" | "can">) => {
  if (access.kind === "signedIn") {
    return;
  }

  if (!ctx.actor.isActive) {
    throw sessionExpired();
  }

  if (access.kind === "activeEmployee") {
    return;
  }

  if (!ctx.workspace) {
    throw new DomainError({ statusCode: 403, code: "auth.role_not_held", message: "You don't hold that role." });
  }

  if (!("permissions" in access)) {
    return;
  }

  const isAllowed = access.kind === "anyOf" ? ctx.can(...access.permissions) : access.permissions.every((permission) => ctx.can(permission));

  if (!isAllowed) {
    throw new DomainError({ statusCode: 403, code: "auth.role_forbidden", message: "Your role can't do this." });
  }
};
