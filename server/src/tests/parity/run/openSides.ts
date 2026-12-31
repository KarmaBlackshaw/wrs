import { openDb } from "../../db/support/openDb.ts";
import { copyDatabase } from "../rig/copyDatabase.ts";
import type { TTemplates } from "../types.ts";
import type { TOpenSides } from "./types.ts";

const openCopy = async (options: { serverUrl: string; template: string }) => {
  const { url, drop } = await copyDatabase(options);
  const db = openDb(url);

  const close = async () => {
    await db.destroy();
    await drop();
  };

  return { db, close };
};

export const openSides = async ({ serverUrl, templates }: { serverUrl: string; templates: TTemplates }): Promise<TOpenSides> => {
  const oracle = await openCopy({ serverUrl, template: templates.oracle });

  try {
    const node = await openCopy({ serverUrl, template: templates.node });

    const close = async () => {
      await oracle.close();
      await node.close();
    };

    return { oracle: oracle.db, node: node.db, close };
  } catch (error) {
    await oracle.close();

    throw error;
  }
};
