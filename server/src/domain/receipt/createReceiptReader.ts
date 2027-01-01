import { GEMINI_URL, RECEIPT_PROMPT, RECEIPT_SCHEMA, SCAN_TIMEOUT_MS } from "../../constants/receipt.ts";
import { ReceiptReaderError } from "../../lib/errors/receiptReaderError.ts";
import { isRecord } from "../../lib/validation/isRecord.ts";

export type TReceiptReader = (input: { image: Buffer; mime: string; signal: AbortSignal }) => Promise<unknown>;

type TReceiptReaderOptions = { apiKey: string; model: string; baseUrl?: string; timeoutMs?: number };

const ERROR_STATUS_PATTERN = /^[A-Z_]+$/;

const readCandidateText = (payload: unknown) => {
  if (!isRecord(payload) || !Array.isArray(payload.candidates)) {
    return "";
  }

  const [candidate] = payload.candidates;
  const parts = isRecord(candidate) && isRecord(candidate.content) ? candidate.content.parts : null;

  if (!Array.isArray(parts)) {
    return "";
  }

  return parts.map((part) => (isRecord(part) && typeof part.text === "string" ? part.text : "")).join("");
};

const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch {
    return null;
  }
};

const readErrorStatus = (text: string) => {
  const body = parseJson(text);
  const status = isRecord(body) && isRecord(body.error) ? body.error.status : undefined;

  return typeof status === "string" && ERROR_STATUS_PATTERN.test(status) ? status : undefined;
};

const toFailureName = (error: unknown) => {
  if (!(error instanceof Error)) {
    return undefined;
  }

  const { cause } = error;

  return cause instanceof Error && "code" in cause && typeof cause.code === "string" ? cause.code : error.name;
};

export const createReceiptReader =
  ({ apiKey, model, baseUrl = GEMINI_URL, timeoutMs = SCAN_TIMEOUT_MS }: TReceiptReaderOptions): TReceiptReader =>
  async ({ image, mime, signal }) => {
    let status: number | undefined;

    try {
      const response = await fetch(`${baseUrl}/${model}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        redirect: "error",
        signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
        body: JSON.stringify({
          contents: [{ parts: [{ text: RECEIPT_PROMPT }, { inline_data: { mime_type: mime, data: image.toString("base64") } }] }],
          generationConfig: { responseFormat: { text: { mimeType: "APPLICATION_JSON", schema: RECEIPT_SCHEMA } } },
        }),
      });

      status = response.status;

      if (!response.ok) {
        const detail = await response.text();

        throw new ReceiptReaderError({ status, reason: readErrorStatus(detail) });
      }

      const payload: unknown = await response.json();

      return parseJson(readCandidateText(payload));
    } catch (error) {
      if (error instanceof ReceiptReaderError) {
        throw error;
      }

      throw new ReceiptReaderError({ status, reason: toFailureName(error) });
    }
  };
