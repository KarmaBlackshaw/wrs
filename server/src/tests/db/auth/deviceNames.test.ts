import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { NAME_ATTEMPTS } from "../../../constants/auth.ts";
import { openSeededApp } from "../support/openSeededApp.ts";
import { postLogin } from "../support/postLogin.ts";

const DEVICE_A = "10.0.0.1";

const DEVICE_B = "10.0.0.2";

let seeded: Awaited<ReturnType<typeof openSeededApp>>;

const useUpGuesses = async (username: string) => {
  const answers: { statusCode: number; body: string }[] = [];

  for (let index = 0; index < NAME_ATTEMPTS; index += 1) {
    const { statusCode, body } = await postLogin({ app: seeded.app, username, password: "wrong", remoteAddress: DEVICE_A });
    answers.push({ statusCode, body });
  }

  const { statusCode, body } = await postLogin({ app: seeded.app, username, remoteAddress: DEVICE_A });

  return [...answers, { statusCode, body }];
};

beforeAll(async () => {
  seeded = await openSeededApp();
});

afterAll(async () => {
  await seeded.close();
});

describe("a device that has used up its guesses on a username", () => {
  test("does not stop another device, and an unknown username is answered the same", async () => {
    const known = await useUpGuesses("cashier");
    const unknown = await useUpGuesses("nobody");

    const other = await postLogin({ app: seeded.app, username: "cashier", remoteAddress: DEVICE_B });

    expect(known.map(({ statusCode }) => statusCode)).toEqual([...Array.from({ length: NAME_ATTEMPTS }, () => 401), 429]);
    expect(unknown).toEqual(known);
    expect(other.statusCode).toBe(204);
  });
});
