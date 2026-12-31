import type { buildApp } from "../../../app.ts";
import { postLogin } from "./postLogin.ts";
import { toCookies } from "./toCookies.ts";

export const logInCookies = async ({ app, username }: { app: ReturnType<typeof buildApp>; username: string }) => {
  const response = await postLogin({ app, username });

  return toCookies(response);
};
