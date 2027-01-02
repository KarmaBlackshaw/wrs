import type { TWrittenCase } from "../../types.ts";
import { toMemberAccessCases } from "./toMemberAccessCases.ts";

type TPermissionAccessOptions = { permissions: readonly string[]; call: Parameters<typeof toMemberAccessCases>[0]["call"] };

export const toPermissionAccessCases = ({ permissions, call }: TPermissionAccessOptions): TWrittenCase[] =>
  permissions.flatMap((permission) => toMemberAccessCases({ permission, call: (name, options) => call(`${permission}: ${name}`, options) }));
