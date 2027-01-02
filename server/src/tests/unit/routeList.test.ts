import { subscribe, unsubscribe } from "node:diagnostics_channel";
import type { FastifyInstance } from "fastify";
import { describe, expect, onTestFinished, test } from "vitest";
import { buildApp } from "../../app.ts";
import { createPool } from "../../db/createPool.ts";
import { rpcRegistry } from "../../rpc/index.ts";
import { UNREACHABLE_DATABASE_URL } from "./support/unreachableDatabaseUrl.ts";
import { UNUSED_FILES_DIR } from "./support/unusedFilesDir.ts";

const METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"] as const;

const PUBLIC_ROUTES = ["GET /api/health", "HEAD /api/health", "POST /api/auth/login"];

const OWN_ACCESS_KINDS = ["signedIn", "activeEmployee", "workspace"];

const FASTIFY_CREATED = "fastify.initialization";

const isCreation = (message: unknown): message is { fastify: FastifyInstance } => typeof message === "object" && message != null && "fastify" in message;

const readRoutes = async () => {
  const routes: { method: (typeof METHODS)[number]; url: string }[] = [];

  const recordRoutes = (message: unknown) => {
    if (!isCreation(message)) {
      return;
    }

    message.fastify.addHook("onRoute", ({ method, url }) => {
      for (const declared of [method].flat()) {
        const known = METHODS.find((candidate) => candidate === declared);

        if (!known) {
          throw new Error(`Unknown method ${declared}.`);
        }

        routes.push({ method: known, url });
      }
    });
  };

  subscribe(FASTIFY_CREATED, recordRoutes);
  const app = buildApp({ pool: createPool(UNREACHABLE_DATABASE_URL), filesDir: UNUSED_FILES_DIR });
  unsubscribe(FASTIFY_CREATED, recordRoutes);
  onTestFinished(() => app.close());

  await app.ready();

  return { app, routes };
};

describe("route list", () => {
  test("refuses every route without a cookie, except login and health", async () => {
    const { app, routes } = await readRoutes();

    const answers = await Promise.all(
      routes.map(async ({ method, url }) => {
        const { statusCode } = await app.inject({ method, url });

        return { route: `${method} ${url}`, isRefused: statusCode === 401 };
      })
    );

    const open = answers.filter((answer) => !answer.isRefused).map((answer) => answer.route);
    const refused = answers.filter((answer) => answer.isRefused).map((answer) => answer.route);
    expect(open.sort()).toEqual(PUBLIC_ROUTES);
    expect(refused).toEqual(expect.arrayContaining(["POST /api/auth/logout", "POST /api/rpc/:fn"]));
  });

  test("lets only the identity and file functions, the catalog lists, two loan functions and the own pay reads choose access without a permission", () => {
    const names = Object.entries(rpcRegistry)
      .filter(([, entry]) => OWN_ACCESS_KINDS.includes(entry.access.kind))
      .map(([name]) => name);

    expect(names.sort()).toEqual([
      "create_attachment",
      "create_file",
      "delete_attachment",
      "get_loan_schedule",
      "get_me",
      "get_me_summary",
      "get_my_payslip",
      "get_offline_functions",
      "list_attachments",
      "list_container_types",
      "list_products",
      "request_loan",
    ]);
  });
});
