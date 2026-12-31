import type { TestProject } from "vitest/node";
import { startSeededPostgres } from "./support/startSeededPostgres.ts";

declare module "vitest" {
  interface ProvidedContext {
    oracleUrl: string;
    nodeUrl: string;
  }
}

export default async (project: TestProject) => {
  const { oracleUrl, nodeUrl, stop } = await startSeededPostgres();

  project.provide("oracleUrl", oracleUrl);
  project.provide("nodeUrl", nodeUrl);

  return stop;
};
