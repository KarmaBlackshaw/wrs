import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { DEVICE_ATTEMPTS } from "../../../constants/auth.ts";
import { logInCookies } from "../support/logInCookies.ts";
import { openSeededApp } from "../support/openSeededApp.ts";
import { postLogin } from "../support/postLogin.ts";

const MAX_CHECKS_WHILE_SERVING = 3;

const HANG_TIMEOUT_MS = 300_000;

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let cookies: Awaited<ReturnType<typeof logInCookies>>;

const guess = (username: string) => postLogin({ app: seeded.app, username, password: "wrong" });

const countChecked = (statusCodes: number[]) => statusCodes.filter((statusCode) => statusCode === 401).length;

beforeAll(async () => {
  seeded = await openSeededApp();
  cookies = await logInCookies({ app: seeded.app, username: "cashier" });
});

afterAll(async () => {
  await seeded.close();
});

describe("a burst of logins from one device", () => {
  test(
    "serves a signed in caller, refuses what cannot wait with 503 and counts only checked guesses",
    async () => {
      const answered: number[] = [];

      const guesses = Array.from({ length: DEVICE_ATTEMPTS }, async (_, index) => {
        const response = await guess(`burst-${index}`);
        answered.push(response.statusCode);

        return response;
      });

      await Promise.race(guesses);

      const checkedBefore = countChecked(answered);
      const me = await seeded.app.inject({ method: "POST", url: "/api/rpc/get_me", payload: {}, cookies });
      const checkedWhileServing = countChecked(answered) - checkedBefore;
      const isBurstPending = answered.length < DEVICE_ATTEMPTS;
      const responses = await Promise.all(guesses);
      const statusCodes = responses.map(({ statusCode }) => statusCode);
      const checked = countChecked(statusCodes);
      const later: number[] = [];

      for (let index = checked; index <= DEVICE_ATTEMPTS; index += 1) {
        const { statusCode } = await guess(`later-${index}`);
        later.push(statusCode);
      }

      expect(checkedWhileServing).toBeLessThanOrEqual(MAX_CHECKS_WHILE_SERVING);
      expect(me.statusCode).toBe(200);
      expect(isBurstPending).toBe(true);
      expect(new Set(statusCodes)).toEqual(new Set([401, 503]));
      expect(responses.find(({ statusCode }) => statusCode === 503)?.json()).toEqual({ code: "internal", message: "The server is busy. Try again." });
      expect(later).toEqual([...Array.from({ length: DEVICE_ATTEMPTS - checked }, () => 401), 429]);
    },
    HANG_TIMEOUT_MS
  );
});
