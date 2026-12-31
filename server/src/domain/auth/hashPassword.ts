import { runPasswordTask } from "./runPasswordTask.ts";

export const hashPassword = async (password: string) => {
  const passwordHash = await runPasswordTask({ name: "hashPasswordTask", password });

  if (typeof passwordHash !== "string") {
    throw new Error("The password was not hashed.");
  }

  return passwordHash;
};
