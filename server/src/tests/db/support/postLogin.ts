import type { buildApp } from "../../../app.ts";
import { SEEDED_PASSWORD } from "./seededPassword.ts";

type TPostLoginOptions = { app: ReturnType<typeof buildApp>; username: string; password?: string; remoteAddress?: string };

export const postLogin = ({ app, username, password = SEEDED_PASSWORD, remoteAddress }: TPostLoginOptions) =>
  app.inject({ method: "POST", url: "/api/auth/login", remoteAddress, payload: { username, password } });
