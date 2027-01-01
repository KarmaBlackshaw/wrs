import closeWithGrace from "close-with-grace";
import { buildApp, DRAIN_MS } from "./app.ts";
import { ENV_PROBLEM_HEADING } from "./constants/env.ts";
import { createPool } from "./db/createPool.ts";
import { prepareFilesDir } from "./domain/file/prepareFilesDir.ts";
import { readEnv } from "./env.ts";

const { env, problem } = readEnv(process.env);

if (problem != null) {
  console.error(problem);
  process.exit(1);
}

const filesProblem = await prepareFilesDir(env.FILES_DIR, new Date());

if (filesProblem !== undefined) {
  console.error(`${ENV_PROBLEM_HEADING}\n${filesProblem}`);
  process.exit(1);
}

const app = buildApp({ pool: createPool(env.DATABASE_URL), filesDir: env.FILES_DIR, logger: true });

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
