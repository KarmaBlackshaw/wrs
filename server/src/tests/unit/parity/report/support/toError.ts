import type { TErrorCode } from "@wrs/contract/common";
import type { TOutcome } from "../../../../parity/types.ts";

export const toError = (code: TErrorCode): TOutcome => ({ kind: "error", statusCode: 409, body: { code, message: "x" } });
