import { sql, type Expression } from "kysely";
import type { ContainerLocation } from "../../db/types.gen.ts";

type TLocationLabelOptions = { kind: Expression<ContainerLocation>; riderName: Expression<string>; customerName: Expression<string> };

export const locationLabel = ({ kind, riderName, customerName }: TLocationLabelOptions) =>
  sql<string>`case ${kind} when 'rider' then ${riderName} when 'customer' then ${customerName} when 'station' then 'Station' else 'External' end`;
