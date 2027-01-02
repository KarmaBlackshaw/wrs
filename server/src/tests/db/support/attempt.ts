import { DomainError } from "../../../lib/errors/domainError.ts";

export const attempt = async (call: () => Promise<unknown>) => {
  try {
    await call();

    return "done";
  } catch (error) {
    if (error instanceof DomainError) {
      return error.body;
    }

    throw error;
  }
};
