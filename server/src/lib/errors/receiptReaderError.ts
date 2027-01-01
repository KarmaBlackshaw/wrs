type TReceiptReaderFailure = { status?: number; reason?: string };

export class ReceiptReaderError extends Error {
  readonly failure: TReceiptReaderFailure;

  constructor(failure: TReceiptReaderFailure) {
    super("The receipt reader failed.");
    this.failure = failure;
  }
}
