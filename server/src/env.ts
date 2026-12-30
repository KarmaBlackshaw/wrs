import { isIP } from "node:net";
import { z } from "zod";
import { DATABASE_PROTOCOLS } from "./constants/database.ts";

const PORT_RULE = "must be a whole number from 1 to 65535";
const DATABASE_URL_RULE = "must be a postgres:// address, such as postgres://user:password@127.0.0.1:5432/wrs";

const envSchema = z.object({
  HOST: z
    .string()
    .refine((host) => isIP(host) > 0, "must be an IP address, such as 127.0.0.1")
    .default("127.0.0.1"),
  PORT: z.coerce.number(PORT_RULE).int(PORT_RULE).min(1, PORT_RULE).max(65_535, PORT_RULE).default(3000),
  DATABASE_URL: z.string(DATABASE_URL_RULE).refine((text) => {
    const url = URL.parse(text);

    return url != null && DATABASE_PROTOCOLS.includes(url.protocol) && url.hostname !== "" && url.pathname.length > 1;
  }, DATABASE_URL_RULE),
});

export type TEnv = z.output<typeof envSchema>;

export type TEnvResult = { env: TEnv; problem?: undefined } | { env?: undefined; problem: string };

export const readEnv = (source: NodeJS.ProcessEnv): TEnvResult => {
  const filled = Object.entries(source).filter(([, value]) => value?.trim());
  const { data, error } = envSchema.safeParse(Object.fromEntries(filled));

  if (error) {
    const lines = error.issues.map(({ path, message }) => `  ${path.join(".")}: ${message}`);

    return { problem: ["The server did not start. Fix these environment variables:", ...lines].join("\n") };
  }

  return { env: data };
};
