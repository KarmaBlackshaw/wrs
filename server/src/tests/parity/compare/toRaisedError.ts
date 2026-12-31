import { errorCodeSchema } from "@wrs/contract/common";
import { z } from "zod";
import type { TErrorResponse } from "../../../lib/errors/clientErrorResponse.ts";
import { isJsonObject } from "../build/isJsonObject.ts";
import type { TRawError } from "../types.ts";
import { parseJson } from "./parseJson.ts";

const messageSchema = z.object({ code: errorCodeSchema, message: z.string(), details: z.string().nullish() });
const detailSchema = z.object({ status: z.number().int() });

export const toRaisedError = ({ message, detail }: TRawError): TErrorResponse | undefined => {
  const raised = messageSchema.safeParse(parseJson(message));
  const response = detailSchema.safeParse(parseJson(detail));

  if (!raised.success || !response.success) {
    return undefined;
  }

  const { code, message: text, details: detailsText } = raised.data;
  const details = parseJson(detailsText ?? undefined);

  return { statusCode: response.data.status, body: { code, message: text, ...(isJsonObject(details) && { details }) } };
};
