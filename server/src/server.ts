import closeWithGrace from "close-with-grace";
import { buildApp, DRAIN_MS } from "./app.ts";
import { readEnv } from "./env.ts";

const { env, problem } = readEnv(process.env);

if (problem != null) {
  console.error(problem);
  process.exit(1);
}

const app = buildApp({ logger: true });

closeWithGrace({ delay: DRAIN_MS + 2_000, logger: app.log }, async ({ err, signal }) => {
  if (err) {
    app.log.error(err);
  }

  app.log.info({ signal }, "server closing");
  await app.close();
  app.log.info("server closed");
});

await app.listen({ host: env.HOST, port: env.PORT });
