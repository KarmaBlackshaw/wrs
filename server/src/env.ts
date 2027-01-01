import { isIP } from "node:net";
import { isAbsolute } from "node:path";
import { z } from "zod";
import { DATABASE_PROTOCOLS } from "./constants/database.ts";
import { ENV_PROBLEM_HEADING } from "./constants/env.ts";

const FILES_DIR_RULE = "must be the full path of an existing folder, such as C:\\wrs\\files";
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
  FILES_DIR: z.string(FILES_DIR_RULE).refine((path) => isAbsolute(path), FILES_DIR_RULE),
});

export type TEnv = z.output<typeof envSchema>;

export type TEnvResult = { env: TEnv; problem?: undefined } | { env?: undefined; problem: string };

export const readEnv = (source: NodeJS.ProcessEnv): TEnvResult => {
  const filled = Object.entries(source).filter(([, value]) => value?.trim());
  const { data, error } = envSchema.safeParse(Object.fromEntries(filled));

  if (error) {
    const lines = error.issues.map(({ path, message }) => `  ${path.join(".")}: ${message}`);

    return { problem: [ENV_PROBLEM_HEADING, ...lines].join("\n") };
  }

  return { env: data };
};
