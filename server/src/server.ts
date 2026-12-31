import closeWithGrace from "close-with-grace";
import { buildApp, DRAIN_MS } from "./app.ts";
import { createPool } from "./db/createPool.ts";
import { readEnv } from "./env.ts";

const { env, problem } = readEnv(process.env);

if (problem != null) {
  console.error(problem);
  process.exit(1);
}

const app = buildApp({ pool: createPool(env.DATABASE_URL), logger: true });

const logFailure = (failure: unknown) => {
  app.log.error(typeof failure === "string" ? failure : { err: failure });
};

closeWithGrace({ delay: DRAIN_MS + 2_000, logger: { error: logFailure } }, async ({ err, signal }) => {
  if (err) {
    logFailure(err);
  }

  app.log.info({ signal }, "server closing");
  await app.close();
  app.log.info("server closed");
});

await app.listen({ host: env.HOST, port: env.PORT });
