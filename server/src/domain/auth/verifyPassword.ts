import { runPasswordTask } from "./runPasswordTask.ts";

export const verifyPassword = async ({ password, hash }: { password: string; hash: string | undefined }) => {
  const isMatch = await runPasswordTask({ name: "checkPasswordTask", password, hash });

  return isMatch === true;
};
