import { workspaceSchema, type TWorkspace } from "@wrs/contract/auth";

export const toWorkspaces = (held: readonly TWorkspace[]) =>
  workspaceSchema.options.filter((workspace) => held.includes(workspace) && (workspace !== "staff" || !held.includes("cashier")));
