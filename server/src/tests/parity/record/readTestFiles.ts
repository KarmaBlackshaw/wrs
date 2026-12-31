import { readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { listFiles } from "../../../db/listFiles.ts";
import { SUPABASE_DIR } from "./supabaseDir.ts";
import { toScript } from "./toScript.ts";

export type TTestFile = { file: string; script: string };

const TESTS_DIR = join(SUPABASE_DIR, "tests");
const HELPERS = ["as_employee", "roles", "seed_scope"].map((name) => join(TESTS_DIR, "helpers", `${name}.sql`));

const readTexts = async (paths: readonly string[]) => {
  const texts = await Promise.all(paths.map((path) => readFile(path, "utf8")));

  return texts;
};

export const readTestFiles = async (functions?: readonly string[]): Promise<TTestFile[]> => {
  const paths = await listFiles(join(TESTS_DIR, "database"), ".sql");
  const texts = await readTexts(paths);
  const helperTexts = await readTexts(HELPERS);
  const helpers = helperTexts.join("\n");

  const hasFunction = (text: string) => {
    const words = new Set(text.match(/\w+/g));

    return functions == null || functions.some((fn) => words.has(fn));
  };

  return paths.flatMap((path, index) => {
    const text = texts[index];

    return text != null && hasFunction(text) ? [{ file: basename(path), script: toScript({ text, helpers }) }] : [];
  });
};
