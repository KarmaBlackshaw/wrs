import type { ServerResponse } from "node:http";

export const toAbandonSignal = (response: ServerResponse) => {
  const controller = new AbortController();

  const abortUnanswered = () => {
    if (!response.writableFinished) {
      controller.abort();
    }
  };

  if (response.closed) {
    abortUnanswered();
  } else {
    response.once("close", abortUnanswered);
  }

  return controller.signal;
};
