type TLoggedError = { type: string; message: string; stack: string; code?: string; constraint?: string };

export const toLoggedError = (error: Error): TLoggedError => {
  if (!(error instanceof Error)) {
    return { type: typeof error, message: typeof error === "string" ? error : "", stack: "" };
  }

  return {
    type: error.constructor.name,
    message: error.message,
    stack: error.stack ?? "",
    ...("code" in error && typeof error.code === "string" ? { code: error.code } : {}),
    ...("constraint" in error && typeof error.constraint === "string" ? { constraint: error.constraint } : {}),
  };
};
