import { ATTEMPT_WINDOW_SECONDS, DEVICE_ATTEMPTS, NAME_ATTEMPTS } from "../../constants/auth.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { createAttemptCounter } from "./createAttemptCounter.ts";

export type TLoginLimiter = { attempt: <T>(keys: { username: string; address: string }, run: () => Promise<T>) => Promise<T> };

const tooManyAttempts = () => new DomainError({ statusCode: 429, code: "internal", message: "Too many attempts. Wait a moment." });

export const createLoginLimiter = (): TLoginLimiter => {
  const windowMs = ATTEMPT_WINDOW_SECONDS * 1000;
  const takeDevicePoint = createAttemptCounter({ points: DEVICE_ATTEMPTS, windowMs });
  const takeNamePoint = createAttemptCounter({ points: NAME_ATTEMPTS, windowMs });

  return {
    attempt: async ({ username, address }, run) => {
      const refundDevice = takeDevicePoint(address);

      if (refundDevice == null) {
        throw tooManyAttempts();
      }

      const refundName = takeNamePoint(username);

      if (refundName == null) {
        refundDevice();

        throw tooManyAttempts();
      }

      let isWrongGuess = false;

      try {
        const result = await run();

        return result;
      } catch (error) {
        isWrongGuess = error instanceof DomainError && error.body.code === "auth.invalid_credentials";

        throw error;
      } finally {
        if (!isWrongGuess) {
          refundDevice();
          refundName();
        }
      }
    },
  };
};
