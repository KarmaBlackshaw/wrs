import { compareSync, getRounds, hashSync } from "bcryptjs";
import { describe, expect, test, vi } from "vitest";
import { PASSWORD_COST } from "../../../../constants/auth.ts";
import { checkPasswordTask } from "../../../../domain/auth/worker/checkPasswordTask.ts";

vi.mock("bcryptjs", { spy: true });

const SEEDED_COST = 6;

const HANG_TIMEOUT_MS = 300_000;

const CHEAP_HASH = hashSync("wrs12345", SEEDED_COST);

const STRONG_HASH = hashSync("wrs12345", PASSWORD_COST);

describe("checkPasswordTask", { timeout: HANG_TIMEOUT_MS }, () => {
  test.each([
    { check: "the right password on a cheap hash", password: "wrs12345", hash: CHEAP_HASH, isMatch: true, rounds: [SEEDED_COST] },
    { check: "a wrong password on a cheap hash", password: "wrong", hash: CHEAP_HASH, isMatch: false, rounds: [SEEDED_COST, PASSWORD_COST] },
    { check: "a wrong password on a hash of cost 12", password: "wrong", hash: STRONG_HASH, isMatch: false, rounds: [PASSWORD_COST] },
    { check: "an unknown name", password: "wrs12345", hash: undefined, isMatch: false, rounds: [PASSWORD_COST] },
  ])("answers $isMatch for $check, after comparing costs $rounds", ({ password, hash, isMatch, rounds }) => {
    vi.mocked(compareSync).mockClear();

    const result = checkPasswordTask({ password, hash });

    const comparedRounds = vi.mocked(compareSync).mock.calls.map(([, storedHash]) => getRounds(storedHash));
    expect(result).toBe(isMatch);
    expect(comparedRounds).toEqual(rounds);
  });
});
