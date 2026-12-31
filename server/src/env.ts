import { isIP } from "node:net";
import { z } from "zod";

const PORT_RULE = "must be a whole number from 1 to 65535";

const envSchema = z.object({
  HOST: z
    .string()
    .refine((host) => isIP(host) > 0, "must be an IP address, such as 127.0.0.1")
    .default("127.0.0.1"),
  PORT: z.coerce.number(PORT_RULE).int(PORT_RULE).min(1, PORT_RULE).max(65_535, PORT_RULE).default(3000),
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
