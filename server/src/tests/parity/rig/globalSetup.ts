import type { TestProject } from "vitest/node";
import type { TTemplates } from "../types.ts";
import { createTemplates } from "./createTemplates.ts";

declare module "vitest" {
  interface ProvidedContext {
    parityTemplates: TTemplates;
  }
}

export default async (project: TestProject) => {
  const { oracleUrl, nodeUrl } = project.getProvidedContext();

  if (!oracleUrl || !nodeUrl) {
    throw new Error("The parity setup needs the database addresses: list src/tests/db/setup.ts before it in globalSetup.");
  }

  const templates = await createTemplates({ oracleUrl, nodeUrl });
  project.provide("parityTemplates", templates);
};
