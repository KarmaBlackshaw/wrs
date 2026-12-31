import { SETUP_TIME } from "./setupTime.ts";

export const toRoleStatements = ({ id, name, codes = [] }: { id: string; name: string; codes?: readonly string[] }) => [
  `insert into public.roles (id, name, created_at, updated_at) values ('${id}', '${name}', '${SETUP_TIME}', '${SETUP_TIME}')`,
  ...codes.map((code) => `insert into public.role_permissions (role_id, permission) values ('${id}', '${code}')`),
];
