import { PASSWORD_QUEUE_LIMIT } from "../../constants/auth.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { passwordPool } from "./passwordPool.ts";

export type TPasswordTask = { name: "checkPasswordTask"; password: string; hash: string | undefined } | { name: "hashPasswordTask"; password: string };

export const runPasswordTask = async (task: TPasswordTask) => {
  if (passwordPool.queueSize >= PASSWORD_QUEUE_LIMIT) {
    throw new DomainError({ statusCode: 503, code: "internal", message: "The server is busy. Try again." });
  }

  const result = await passwordPool.run(task, { filename: new URL(`./worker/${task.name}.ts`, import.meta.url).href, name: task.name });

  return result;
};
