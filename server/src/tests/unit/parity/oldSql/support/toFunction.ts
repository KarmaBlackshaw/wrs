import type { TOldObject } from "../../../../parity/types.ts";

export const toFunction = ({ name, body, header = " LANGUAGE plpgsql" }: { name: string; body: string; header?: string }): TOldObject => ({
  kind: "function",
  name,
  source: `CREATE OR REPLACE FUNCTION ${name}()\n RETURNS void\n${header}\nAS $function$\n${body}\n$function$\n\nanon=false\nauthenticated=true`,
});
