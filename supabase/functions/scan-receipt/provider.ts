import { encodeBase64 } from "jsr:@std/encoding@1/base64";
import { RECEIPT_PROMPT, RECEIPT_SCHEMA } from "./prompt.ts";

export type TReceiptReader = (input: {
  image: Blob;
  mime: string;
}) => Promise<unknown>;

const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models";
const DEFAULT_MODEL = "gemini-4-hydrogen";
const TIMEOUT_MS = 40_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value != null && !Array.isArray(value);
}

function readCandidateText(payload: unknown) {
  if (!isRecord(payload) || !Array.isArray(payload.candidates)) {
    return "";
  }

  const [candidate] = payload.candidates;
  const parts =
    isRecord(candidate) && isRecord(candidate.content)
      ? candidate.content.parts
      : null;

  if (!Array.isArray(parts)) {
    return "";
  }

  return parts
    .map((part) =>
      isRecord(part) && typeof part.text === "string" ? part.text : "",
    )
    .join("");
}

function parseJson(text: string) {
  try {
    return JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch {
    return null;
  }
}

export function createReceiptReader(): TReceiptReader | null {
  const apiKey = Deno.env.get("GEMINI_API_KEY");

  if (apiKey == null || apiKey === "") {
    return null;
  }

  const model = Deno.env.get("RECEIPT_OCR_MODEL") ?? DEFAULT_MODEL;

  return async ({ image, mime }) => {
    const buffer = await image.arrayBuffer();
    const data = encodeBase64(new Uint8Array(buffer));

    const response = await fetch(`${GEMINI_URL}/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: RECEIPT_PROMPT },
              { inline_data: { mime_type: mime, data } },
            ],
          },
        ],
        generationConfig: {
          responseFormat: {
            text: { mimeType: "APPLICATION_JSON", schema: RECEIPT_SCHEMA },
          },
        },
      }),
    });

    if (!response.ok) {
      const detail = await response.text();

      console.error("receipt reader request failed", response.status, detail);

      return null;
    }

    const payload = await response.json();

    return parseJson(readCandidateText(payload));
  };
}
