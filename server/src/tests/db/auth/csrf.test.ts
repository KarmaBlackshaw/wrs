import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { logInCookies } from "../support/logInCookies.ts";
import { openSeededApp } from "../support/openSeededApp.ts";
import { postLogin } from "../support/postLogin.ts";
import { SEEDED_PASSWORD } from "../support/seededPassword.ts";
import { toCookies } from "../support/toCookies.ts";

const CREDENTIALS = JSON.stringify({ username: "cashier", password: SEEDED_PASSWORD });

const LOGIN_URL = "/api/auth/login";

const LOGOUT_URL = "/api/auth/logout";

const RPC_URL = "/api/rpc/get_me";

const ROUTES = [
  { url: LOGIN_URL, json: CREDENTIALS },
  { url: LOGOUT_URL, json: "{}" },
  { url: RPC_URL, json: "{}" },
];

const FOREIGN_BODIES = [
  { body: "a text body", toRequest: (json: string) => ({ headers: { "content-type": "text/plain" }, payload: json }) },
  { body: "a form body", toRequest: () => ({ headers: { "content-type": "application/x-www-form-urlencoded" }, payload: "a=1" }) },
  { body: "a body without a type", toRequest: (json: string) => ({ headers: {}, payload: json }) },
];

const SESSION_COOKIE_ATTRIBUTES = ["HttpOnly", "Max-Age=34560000", "Path=/", "SameSite=Strict", "Secure"];

const CLEARED_COOKIE_ATTRIBUTES = ["Expires=Thu, 01 Jan 1970 00:00:00 GMT", "HttpOnly", "Max-Age=0", "Path=/", "SameSite=Strict", "Secure"];

let seeded: Awaited<ReturnType<typeof openSeededApp>>;

const readSetCookie = (header: string | string[] | number | undefined) => {
  const [pair = "", ...attributes] = String(header).split("; ");
  const [name] = pair.split("=");

  return { name, attributes: attributes.sort() };
};

beforeAll(async () => {
  seeded = await openSeededApp();
});

afterAll(async () => {
  await seeded.close();
});

describe("cross-site calls", () => {
  test("get a session cookie that only this origin sends back", async () => {
    const login = await postLogin({ app: seeded.app, username: "cashier" });
    const cookies = toCookies(login);

    const logout = await seeded.app.inject({ method: "POST", url: LOGOUT_URL, payload: {}, cookies });

    expect(readSetCookie(login.headers["set-cookie"])).toEqual({ name: "__Host-wrs_session", attributes: SESSION_COOKIE_ATTRIBUTES });
    expect(readSetCookie(logout.headers["set-cookie"])).toEqual({ name: "__Host-wrs_session", attributes: CLEARED_COOKIE_ATTRIBUTES });
  });

  describe.each(ROUTES)("on $url", ({ url, json }) => {
    test.each(FOREIGN_BODIES)("are refused with $body", async ({ toRequest }) => {
      const cookies = await logInCookies({ app: seeded.app, username: "cashier" });

      const response = await seeded.app.inject({ method: "POST", url, cookies, ...toRequest(json) });

      const session = await seeded.app.inject({ method: "POST", url: RPC_URL, payload: {}, cookies });
      expect(response.statusCode).toBe(415);
      expect(response.json()).toEqual({ code: "validation", message: "This content type is not supported." });
      expect(response.cookies).toEqual([]);
      expect(session.statusCode).toBe(200);
    });

    test("are refused without a body", async () => {
      const cookies = await logInCookies({ app: seeded.app, username: "cashier" });

      const response = await seeded.app.inject({ method: "POST", url, cookies });

      const session = await seeded.app.inject({ method: "POST", url: RPC_URL, payload: {}, cookies });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ code: "validation", message: "The request is invalid." });
      expect(session.statusCode).toBe(200);
    });

    test("get no CORS header, on the preflight or the call", async () => {
      const cookies = await logInCookies({ app: seeded.app, username: "cashier" });
      const origin = "https://attacker.example";

      const preflight = await seeded.app.inject({ method: "OPTIONS", url, headers: { origin, "access-control-request-method": "POST" } });
      const call = await seeded.app.inject({ method: "POST", url, cookies, headers: { origin, "content-type": "application/json" }, payload: json });

      const corsHeaders = [preflight, call].flatMap((response) => Object.keys(response.headers).filter((header) => header.startsWith("access-control-")));
      expect(preflight.statusCode).toBe(404);
      expect(corsHeaders).toEqual([]);
    });
  });
});
