import { createClient } from "npm:@supabase/supabase-js@2";
import { normalizeScan } from "./normalize.ts";
import { createReceiptReader } from "./provider.ts";

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000;

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, apikey, x-client-info, content-type, x-active-role",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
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

  let body: unknown = null;

  try {
    body = await request.json();
  } catch {
    body = null;
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    request.headers.get("apikey") ?? Deno.env.get("SUPABASE_ANON_KEY") ?? "",
    {
      db: { schema: "api" },
      auth: { persistSession: false },
      global: {
        headers: {
          Authorization: authorization,
          "x-active-role": request.headers.get("x-active-role") ?? "",
        },
      },
    },
  );

  const authorized = await supabase.rpc("authorize_receipt_scan", { body });

  if (authorized.error != null) {
    const { code, message, details } = authorized.error;

    return respond(authorized.status >= 400 ? authorized.status : 500, {
      code,
      message,
      details,
      hint: null,
    });
  }

  const grant = authorized.data;

  if (
    !isRecord(grant) ||
    typeof grant.fileId !== "string" ||
    typeof grant.mime !== "string"
  ) {
    return fail(500, "internal", "Something went wrong.");
  }

  const { fileId, mime } = grant;
  const readReceipt = createReceiptReader();

  if (readReceipt == null) {
    return fail(
      503,
      "receipt.scan_unavailable",
      "Receipt scanning isn't set up. Enter the details by hand.",
    );
  }

  const download = await supabase.storage.from("files").download(fileId);

  if (download.error != null || download.data == null) {
    return fail(404, "not_found", "The receipt photo could not be read.");
  }

  if (download.data.size > MAX_IMAGE_BYTES) {
    return fail(422, "file.too_large", "The file is larger than 10 MB.");
  }

  let raw: unknown = null;

  try {
    raw = await readReceipt({ image: download.data, mime });
  } catch (error) {
    console.error("receipt reader errored", error);
  }

  if (raw == null) {
    return fail(
      503,
      "receipt.scan_unavailable",
      "The scanner didn't respond. Enter the details by hand.",
    );
  }

  const today = new Date(Date.now() + MANILA_OFFSET_MS)
    .toISOString()
    .slice(0, 10);
  const fields = normalizeScan(raw, today);

  if (Object.values(fields).every((value) => value == null)) {
    return fail(
      422,
      "receipt.unreadable",
      "Couldn't read this receipt. Enter the details by hand.",
    );
  }

  return respond(200, fields);
});
