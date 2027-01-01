import type { TJson } from "../../types.ts";

export const toSettingStatement = ({ key, value, effectiveFrom }: { key: string; value: TJson; effectiveFrom: string }) =>
  `insert into public.settings (key, value, effective_from) values ('${key}', '${JSON.stringify(value)}'::jsonb, '${effectiveFrom}'::timestamptz)`;
