import { createClient } from "npm:@supabase/supabase-js@2";
import { encodeBase64 } from "jsr:@std/encoding@1/base64";
import { normalizeScan } from "./normalize.ts";

const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models";
const DEFAULT_MODEL = "gemini-4-hydrogen";
const GEMINI_TIMEOUT_MS = 40_000;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000;

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type, x-active-role",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const PROMPT = [
  "Read this receipt photo and extract four fields.",
  "merchant: the store or business name printed on the receipt.",
  "date: the purchase date as YYYY-MM-DD.",
  "total: the final amount paid, as a plain number without currency symbols or thousands separators.",
  "tax: the VAT or tax amount printed on the receipt, as a plain number, or null when none is printed.",
  "Use null for anything you cannot read clearly. Never guess.",
].join("\n");

const RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    merchant: { type: ["string", "null"] },
    date: { type: ["string", "null"] },
    total: { type: ["number", "null"] },
    tax: { type: ["number", "null"] },
  },
  required: ["merchant", "date", "total", "tax"],
};

function respond(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

function fail(status: number, code: string, message: string) {
  return respond(status, { code, message, details: null, hint: null });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value != null && !Array.isArray(value);
}

function readCandidateText(payload: unknown) {
  if (!isRecord(payload) || !Array.isArray(payload.candidates)) {
    return "";
  }

  const [candidate] = payload.candidates;
  const parts = isRecord(candidate) && isRecord(candidate.content) ? candidate.content.parts : null;

  if (!Array.isArray(parts)) {
    return "";
  }

  return parts.map((part) => (isRecord(part) && typeof part.text === "string" ? part.text : "")).join("");
}

function parseJson(text: string) {
  try {
    return JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch {
    return null;
  }
}

async function readReceipt({ image, mime, apiKey }: { image: Blob; mime: string; apiKey: string }) {
  const model = Deno.env.get("RECEIPT_OCR_MODEL") ?? DEFAULT_MODEL;
  const data = encodeBase64(new Uint8Array(await image.arrayBuffer()));

  const response = await fetch(`${GEMINI_URL}/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
    body: JSON.stringify({
      contents: [{ parts: [{ text: PROMPT }, { inline_data: { mime_type: mime, data } }] }],
      generationConfig: { responseFormat: { text: { mimeType: "APPLICATION_JSON", schema: RESPONSE_SCHEMA } } },
    }),
  });

  if (!response.ok) {
    console.error("gemini request failed", response.status, await response.text());

    return null;
  }

  return parseJson(readCandidateText(await response.json()));
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }

  if (request.method !== "POST") {
    return fail(405, "validation", "Use POST.");
  }

  const authorization = request.headers.get("Authorization");

  if (authorization == null) {
    return fail(401, "unauthorized", "Log in to scan receipts.");
  }

  const body = await request.json().catch(() => null);
  const supabase = createClient(Deno.env.get("SUPABASE_URL") ?? "", request.headers.get("apikey") ?? Deno.env.get("SUPABASE_ANON_KEY") ?? "", {
    db: { schema: "api" },
    auth: { persistSession: false },
    global: { headers: { Authorization: authorization, "x-active-role": request.headers.get("x-active-role") ?? "" } },
  });

  const authorized = await supabase.rpc("authorize_receipt_scan", { body });

  if (authorized.error != null) {
    const { code, message, details } = authorized.error;

    return respond(authorized.status >= 400 ? authorized.status : 500, { code, message, details, hint: null });
  }

  const grant = authorized.data;

  if (!isRecord(grant) || typeof grant.fileId !== "string" || typeof grant.mime !== "string") {
    return fail(500, "internal", "Something went wrong.");
  }

  const { fileId, mime } = grant;
  const apiKey = Deno.env.get("GEMINI_API_KEY");

  if (apiKey == null || apiKey === "") {
    return fail(503, "receipt.scan_unavailable", "Receipt scanning isn't set up. Enter the details by hand.");
  }

  const download = await supabase.storage.from("files").download(fileId);

  if (download.error != null || download.data == null) {
    return fail(404, "not_found", "The receipt photo could not be read.");
  }

  if (download.data.size > MAX_IMAGE_BYTES) {
    return fail(422, "file.too_large", "The file is larger than 10 MB.");
  }

  const raw = await readReceipt({ image: download.data, mime, apiKey }).catch((error) => {
    console.error("gemini request errored", error);

    return null;
  });

  if (raw == null) {
    return fail(503, "receipt.scan_unavailable", "The scanner didn't respond. Enter the details by hand.");
  }

  const today = new Date(Date.now() + MANILA_OFFSET_MS).toISOString().slice(0, 10);
  const fields = normalizeScan(raw, today);

  if (Object.values(fields).every((value) => value == null)) {
    return fail(422, "receipt.unreadable", "Couldn't read this receipt. Enter the details by hand.");
  }

  return respond(200, fields);
});
