import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ATTEMPT_WINDOW_SECONDS, DEVICE_ATTEMPTS, NAME_ATTEMPTS } from "../../../../constants/auth.ts";
import { createLoginLimiter, type TLoginLimiter } from "../../../../domain/auth/createLoginLimiter.ts";
import { DomainError } from "../../../../lib/errors/domainError.ts";

const WINDOW_MS = ATTEMPT_WINDOW_SECONDS * 1000;

const REFUSED = { statusCode: 429, body: { code: "internal", message: "Too many attempts. Wait a moment." } };

const WRONG = { statusCode: 401, body: { code: "auth.invalid_credentials", message: "Wrong username or password." } };

const guessWrong = async () => {
  throw new DomainError({ statusCode: 401, code: "auth.invalid_credentials", message: "Wrong username or password." });
};

const guessRight = async () => "token";

const spendWrong = async ({ limiter, count, toKeys }: { limiter: TLoginLimiter; count: number; toKeys: (index: number) => [string, string] }) => {
  for (let index = 0; index < count; index += 1) {
    const [username, address] = toKeys(index);
    const attempt = limiter.attempt({ username, address }, guessWrong);

    await expect(attempt).rejects.toMatchObject(WRONG);
  }
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("createLoginLimiter", () => {
  test("refuses a name after 10 wrong guesses, from any device, without running the check", async () => {
    const limiter = createLoginLimiter();
    const run = vi.fn(guessRight);
    await spendWrong({ limiter, count: NAME_ATTEMPTS, toKeys: (index) => ["owner", `10.0.0.${index}`] });

    const refused = limiter.attempt({ username: "owner", address: "10.0.1.1" }, run);

    await expect(refused).rejects.toMatchObject(REFUSED);
    expect(run).not.toHaveBeenCalled();
    expect(NAME_ATTEMPTS).toBe(10);
  });

  test("refuses a device after 30 wrong guesses, for any name", async () => {
    const limiter = createLoginLimiter();
    await spendWrong({ limiter, count: DEVICE_ATTEMPTS, toKeys: (index) => [`name${index}`, "10.0.0.1"] });

    const refused = limiter.attempt({ username: "fresh", address: "10.0.0.1" }, guessRight);

    await expect(refused).rejects.toMatchObject(REFUSED);
    expect(DEVICE_ATTEMPTS).toBe(30);
  });

  test("counts parallel guesses before any of them finishes", async () => {
    const limiter = createLoginLimiter();
    const run = vi.fn(guessWrong);

    const results = await Promise.allSettled(Array.from({ length: 15 }, () => limiter.attempt({ username: "owner", address: "10.0.0.1" }, run)));

    const refusals = results.filter((result) => result.status === "rejected" && result.reason instanceof DomainError && result.reason.statusCode === 429);
    expect(run).toHaveBeenCalledTimes(NAME_ATTEMPTS);
    expect(refusals).toHaveLength(5);
  });

  test("gives both points back after a success", async () => {
    const limiter = createLoginLimiter();
    const keys = { username: "owner", address: "10.0.0.1" };
    await spendWrong({ limiter, count: NAME_ATTEMPTS - 1, toKeys: () => ["owner", "10.0.0.1"] });

    for (let index = 0; index < DEVICE_ATTEMPTS; index += 1) {
      const token = await limiter.attempt(keys, guessRight);

      expect(token).toBe("token");
    }

    await spendWrong({ limiter, count: 1, toKeys: () => ["owner", "10.0.0.1"] });
    await spendWrong({ limiter, count: DEVICE_ATTEMPTS - NAME_ATTEMPTS, toKeys: (index) => [`name${index}`, "10.0.0.1"] });
  });

  test.each([
    new DomainError({ statusCode: 403, code: "auth.inactive", message: "This account is inactive." }),
    new Error("Connection terminated unexpectedly"),
  ])("gives both points back when the check fails with $message", async (failure) => {
    const limiter = createLoginLimiter();
    const keys = { username: "owner", address: "10.0.0.1" };

    for (let index = 0; index <= DEVICE_ATTEMPTS; index += 1) {
      const attempt = limiter.attempt(keys, () => Promise.reject(failure));

      await expect(attempt).rejects.toBe(failure);
    }
  });

  test("allows a name again when its window ends", async () => {
    const limiter = createLoginLimiter();
    const keys = { username: "owner", address: "10.0.0.1" };
    await spendWrong({ limiter, count: NAME_ATTEMPTS, toKeys: () => ["owner", "10.0.0.1"] });

    await vi.advanceTimersByTimeAsync(WINDOW_MS - 1);
    const tooEarly = limiter.attempt(keys, guessRight);

    await expect(tooEarly).rejects.toMatchObject(REFUSED);
    await vi.advanceTimersByTimeAsync(1);
    const token = await limiter.attempt(keys, guessRight);
    expect(token).toBe("token");
    expect(ATTEMPT_WINDOW_SECONDS).toBe(900);
  });

  test("forgets a name when its window ends, after all its points came back once", async () => {
    const limiter = createLoginLimiter();
    const keys = { username: "owner", address: "10.0.0.1" };
    await limiter.attempt(keys, guessRight);
    await spendWrong({ limiter, count: NAME_ATTEMPTS, toKeys: () => ["owner", "10.0.0.1"] });

    await vi.advanceTimersByTimeAsync(WINDOW_MS);
    const token = await limiter.attempt(keys, guessRight);

    expect(token).toBe("token");
  });

  test("costs the device nothing when the name is full", async () => {
    const limiter = createLoginLimiter();
    await spendWrong({ limiter, count: NAME_ATTEMPTS, toKeys: () => ["owner", "10.0.0.1"] });

    for (let index = 0; index < DEVICE_ATTEMPTS; index += 1) {
      const refused = limiter.attempt({ username: "owner", address: "10.0.0.1" }, guessRight);

      await expect(refused).rejects.toMatchObject(REFUSED);
    }

    await spendWrong({ limiter, count: DEVICE_ATTEMPTS - NAME_ATTEMPTS, toKeys: (index) => [`name${index}`, "10.0.0.1"] });
  });

  test("keeps no key for names and devices whose points all came back", async () => {
    const limiter = createLoginLimiter();
    const failure = new Error("Connection terminated unexpectedly");

    for (let index = 0; index < 1_000; index += 1) {
      const attempt = limiter.attempt({ username: `name${index}`, address: `device${index}` }, () => Promise.reject(failure));

      await expect(attempt).rejects.toBe(failure);
    }

    expect(vi.getTimerCount()).toBe(0);
  });

  test("gains no point when right and wrong guesses of one name run together", async () => {
    const limiter = createLoginLimiter();
    const keys = { username: "owner", address: "10.0.0.1" };

    await Promise.allSettled(Array.from({ length: 8 }, (_, index) => limiter.attempt(keys, index % 2 === 0 ? guessWrong : guessRight)));

    await spendWrong({ limiter, count: NAME_ATTEMPTS - 4, toKeys: () => ["owner", "10.0.0.1"] });
    const refused = limiter.attempt(keys, guessRight);
    await expect(refused).rejects.toMatchObject(REFUSED);
  });

  test("gives no point to the next window when a check of the last one ends late", async () => {
    const limiter = createLoginLimiter();
    const keys = { username: "owner", address: "10.0.0.1" };
    const check = Promise.withResolvers<string>();
    const slow = limiter.attempt(keys, () => check.promise);
    await vi.advanceTimersByTimeAsync(WINDOW_MS);
    await spendWrong({ limiter, count: NAME_ATTEMPTS, toKeys: () => ["owner", "10.0.0.1"] });

    check.resolve("token");
    await slow;

    const refused = limiter.attempt(keys, guessRight);
    await expect(refused).rejects.toMatchObject(REFUSED);
  });

  test.each([
    { limit: "name", count: 25, toUsername: () => "owner" },
    { limit: "device", count: 35, toUsername: (index: number) => `name${index}` },
  ])("keeps no point for an attempt the $limit limit refused", async ({ count, toUsername }) => {
    const limiter = createLoginLimiter();

    const results = await Promise.allSettled(
      Array.from({ length: count }, (_, index) => limiter.attempt({ username: toUsername(index), address: "10.0.0.1" }, guessRight))
    );

    const token = await limiter.attempt({ username: toUsername(0), address: "10.0.0.1" }, guessRight);

    expect(results.filter((result) => result.status === "rejected").length).toBeGreaterThan(0);
    expect(token).toBe("token");
  });
});
