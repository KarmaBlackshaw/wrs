import { DatabaseError } from "pg";

export const describeError = (error: unknown) => {
  if (error instanceof DatabaseError) {
    return `${error.code}: ${error.message}`;
  }

  return error instanceof Error ? error.message : String(error);
};
