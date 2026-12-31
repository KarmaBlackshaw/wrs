import type { TErrorEnvelope } from "@wrs/contract/common";

export type TDomainErrorOptions = TErrorEnvelope & { statusCode: 400 | 401 | 403 | 404 | 409 | 422 | 429 | 501 | 503 };

export class DomainError extends Error {
  readonly statusCode: TDomainErrorOptions["statusCode"];
  readonly body: TErrorEnvelope;

  constructor({ statusCode, ...body }: TDomainErrorOptions) {
    super(body.message);
    this.statusCode = statusCode;
    this.body = body;
  }
}
