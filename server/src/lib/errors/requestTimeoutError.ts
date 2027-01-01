export class RequestTimeoutError extends Error {
  readonly code = "ERR_HTTP_REQUEST_TIMEOUT";

  constructor() {
    super("The request timed out.");
  }
}
