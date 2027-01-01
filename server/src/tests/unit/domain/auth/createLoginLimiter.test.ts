import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ATTEMPT_WINDOW_SECONDS, DEVICE_ATTEMPTS, DEVICE_LOGINS_AT_ONCE, NAME_ATTEMPTS } from "../../../../constants/auth.ts";
import { createLoginLimiter, type TLoginLimiter } from "../../../../domain/auth/createLoginLimiter.ts";
import { DomainError } from "../../../../lib/errors/domainError.ts";

const WINDOW_MS = ATTEMPT_WINDOW_SECONDS * 1000;

const REFUSED = { statusCode: 429, body: { code: "internal", message: "Too many attempts. Wait a moment." } };

const WRONG = { statusCode: 401, body: { code: "auth.invalid_credentials", message: "Wrong username or password." } };

const guessWrong = async () => {
  throw new DomainError({ statusCode: 401, code: "auth.invalid_credentials", message: "Wrong username or password." });
};

const guessRight = async () => "token";

const holdPlaces = ({ limiter, toAddress }: { limiter: TLoginLimiter; toAddress: (index: number) => string }) => {
  const check = Promise.withResolvers<string>();
  const run = vi.fn(() => check.promise);
  const attempts = Array.from({ length: DEVICE_LOGINS_AT_ONCE }, (_, index) => limiter.attempt({ username: `held${index}`, address: toAddress(index) }, run));

  return { check, run, attempts };
};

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
  test("refuses a name after 10 wrong guesses from one device, without running the check", async () => {
    const limiter = createLoginLimiter();
    const run = vi.fn(guessRight);
    await spendWrong({ limiter, count: NAME_ATTEMPTS, toKeys: () => ["owner", "10.0.0.1"] });

    const refused = limiter.attempt({ username: "owner", address: "10.0.0.1" }, run);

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
    await spendWrong({ limiter, count: NAME_ATTEMPTS - 2, toKeys: () => ["owner", "10.0.0.1"] });

    const results = await Promise.allSettled(
      Array.from({ length: DEVICE_LOGINS_AT_ONCE }, () => limiter.attempt({ username: "owner", address: "10.0.0.1" }, run))
    );

    const refusals = results.filter((result) => result.status === "rejected" && result.reason instanceof DomainError && result.reason.statusCode === 429);
    expect(run).toHaveBeenCalledTimes(2);
    expect(refusals).toHaveLength(1);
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

    for (const round of [
      [guessWrong, guessRight, guessWrong],
      [guessRight, guessWrong, guessRight],
      [guessWrong, guessRight],
    ]) {
      await Promise.allSettled(round.map((run) => limiter.attempt(keys, run)));
    }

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
    { limit: "name", spent: NAME_ATTEMPTS - 1, toUsername: () => "owner" },
    { limit: "device", spent: DEVICE_ATTEMPTS - 1, toUsername: (index: number) => `name${index}` },
  ])("keeps no point for an attempt the $limit limit refused", async ({ spent, toUsername }) => {
    const limiter = createLoginLimiter();
    await spendWrong({ limiter, count: spent, toKeys: (index) => [toUsername(index), "10.0.0.1"] });

    const results = await Promise.allSettled(
      Array.from({ length: DEVICE_LOGINS_AT_ONCE }, (_, index) => limiter.attempt({ username: toUsername(index), address: "10.0.0.1" }, guessRight))
    );

    const token = await limiter.attempt({ username: toUsername(0), address: "10.0.0.1" }, guessRight);

    expect(results.filter((result) => result.status === "rejected")).toHaveLength(2);
    expect(token).toBe("token");
  });

  test("refuses a fourth attempt at once, without running the check or counting a guess", async () => {
    const limiter = createLoginLimiter();
    const held = holdPlaces({ limiter, toAddress: () => "10.0.0.1" });
    const run = vi.fn(guessWrong);

    const fourth = limiter.attempt({ username: "owner", address: "10.0.0.1" }, run);

    await expect(fourth).rejects.toMatchObject(REFUSED);
    expect(run).not.toHaveBeenCalled();
    expect(held.run).toHaveBeenCalledTimes(3);
    held.check.resolve("token");
    await Promise.all(held.attempts);
    await spendWrong({ limiter, count: NAME_ATTEMPTS, toKeys: () => ["owner", "10.0.0.1"] });
    await spendWrong({ limiter, count: DEVICE_ATTEMPTS - NAME_ATTEMPTS, toKeys: (index) => [`name${index}`, "10.0.0.1"] });
  });

  test.each([
    { ending: "a success", run: guessRight },
    { ending: "a wrong guess", run: guessWrong },
    {
      ending: "an inactive account",
      run: () => Promise.reject(new DomainError({ statusCode: 403, code: "auth.inactive", message: "This account is inactive." })),
    },
    { ending: "a thrown error", run: () => Promise.reject(new Error("Connection terminated unexpectedly")) },
  ])("frees the place after $ending", async ({ run }) => {
    const limiter = createLoginLimiter();
    const keys = { username: "owner", address: "10.0.0.1" };
    await Promise.allSettled(Array.from({ length: DEVICE_LOGINS_AT_ONCE }, () => limiter.attempt(keys, run)));

    const held = holdPlaces({ limiter, toAddress: () => "10.0.0.1" });
    held.check.resolve("token");
    const tokens = await Promise.all(held.attempts);

    expect(tokens).toEqual(["token", "token", "token"]);
  });

  test("frees the place of an attempt the device limit refused", async () => {
    const limiter = createLoginLimiter();
    await spendWrong({ limiter, count: DEVICE_ATTEMPTS, toKeys: (index) => [`name${index}`, "10.0.0.1"] });

    for (let index = 0; index < DEVICE_LOGINS_AT_ONCE; index += 1) {
      const refused = limiter.attempt({ username: "owner", address: "10.0.0.1" }, guessRight);

      await expect(refused).rejects.toMatchObject(REFUSED);
    }

    await vi.advanceTimersByTimeAsync(WINDOW_MS);
    const held = holdPlaces({ limiter, toAddress: () => "10.0.0.1" });
    held.check.resolve("token");
    const tokens = await Promise.all(held.attempts);

    expect(tokens).toEqual(["token", "token", "token"]);
  });

  test("runs another device while one device holds all its places", async () => {
    const limiter = createLoginLimiter();
    const held = holdPlaces({ limiter, toAddress: () => "10.0.0.1" });

    const token = await limiter.attempt({ username: "owner", address: "10.0.0.2" }, guessRight);

    expect(token).toBe("token");
    expect(DEVICE_LOGINS_AT_ONCE).toBe(3);
    held.check.resolve("token");
    await Promise.all(held.attempts);
  });

  test("counts the places of one /64 network together", async () => {
    const limiter = createLoginLimiter();
    const held = holdPlaces({ limiter, toAddress: (index) => `2001:db8:1:2::${index + 1}` });
    const run = vi.fn(guessRight);

    const fourth = limiter.attempt({ username: "owner", address: "2001:db8:1:2:ffff::1" }, run);

    await expect(fourth).rejects.toMatchObject(REFUSED);
    expect(run).not.toHaveBeenCalled();
    held.check.resolve("token");
    await Promise.all(held.attempts);
  });

  test.each([
    { from: "another device", username: "owner", address: "10.0.0.2" },
    { from: "the same device under another name", username: "cashier", address: "10.0.0.1" },
  ])("runs $from when one device used up its guesses on a name", async ({ username, address }) => {
    const limiter = createLoginLimiter();
    await spendWrong({ limiter, count: NAME_ATTEMPTS, toKeys: () => ["owner", "10.0.0.1"] });

    const token = await limiter.attempt({ username, address }, guessRight);

    expect(token).toBe("token");
  });

  test("counts the 30 wrong guesses of one /64 network together", async () => {
    const limiter = createLoginLimiter();
    await spendWrong({ limiter, count: DEVICE_ATTEMPTS, toKeys: (index) => [`name${index}`, `2001:db8:1:2::${index + 1}`] });

    const refused = limiter.attempt({ username: "fresh", address: "2001:db8:1:2:ffff::1" }, guessRight);

    await expect(refused).rejects.toMatchObject(REFUSED);
    const token = await limiter.attempt({ username: "fresh", address: "2001:db8:1:3::1" }, guessRight);
    expect(token).toBe("token");
  });
});
