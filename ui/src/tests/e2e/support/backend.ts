import { test } from "@playwright/test";
import { AuthApiError } from "@supabase/supabase-js";

import { isRecord } from "../../../lib/api/apiError.ts";
import { toSupabaseError } from "../../../lib/api/supabase/error.ts";

export type TAuthEndpoint = "token" | "logout" | "user";

export const IS_NODE = process.env.VITE_BACKEND === "node";

export const API_URL_PATTERN = IS_NODE ? /^https?:\/\/[^/]+\/api\// : /^https?:\/\/[^/]+\/(auth|rest|storage)\/v1\//;

export const AUTH_PREFIX = IS_NODE ? "/api/auth/" : "/auth/v1/";

const RPC_PREFIX = IS_NODE ? "/api/rpc/" : "/rest/v1/rpc/";

const NODE_AUTH_PATHS: Partial<Record<TAuthEndpoint, string>> = { token: `${AUTH_PREFIX}login`, logout: `${AUTH_PREFIX}logout` };

export function rpcPath(fn: string) {
  return `${RPC_PREFIX}${fn}`;
}

export function authPath(endpoint: TAuthEndpoint) {
  return IS_NODE ? NODE_AUTH_PATHS[endpoint] : `${AUTH_PREFIX}${endpoint}`;
}

export type TRouteAnswer = { status: number; contentType?: string; body?: string };

export function filePath(id?: string) {
  const base = IS_NODE ? "/api/files" : "/storage/v1/object/files";

  return id != null ? `${base}/${id}` : base;
}

export function fileUploadedAnswer(id: string): TRouteAnswer {
  if (IS_NODE) {
    return { status: 204 };
  }

  return { status: 200, contentType: "application/json", body: JSON.stringify({ Id: id, Key: `files/${id}` }) };
}

export function fileNotFoundAnswer(): TRouteAnswer {
  if (IS_NODE) {
    return { status: 404, contentType: "application/json", body: JSON.stringify({ code: "not_found", message: "Not found." }) };
  }

  return { status: 404, contentType: "application/json", body: JSON.stringify({ statusCode: "404", error: "not_found", message: "Object not found" }) };
}

export function scanPathOrSkip() {
  test.skip(IS_NODE, "The Node server has no receipt scan until PR 12");

  return "/functions/v1/scan-receipt";
}

function toAuthError({ status, body }: { status: number; body: Record<string, unknown> }) {
  const message = typeof body.message === "string" ? body.message : "";
  const code = typeof body.code === "string" ? body.code : undefined;

  return new AuthApiError(message, status, code);
}

export function toWire({ path, status, body }: { path: string; status: number; body: unknown }) {
  if (!IS_NODE) {
    return { status, body };
  }

  const isLogin = path === authPath("token");

  if (status < 400) {
    return isLogin ? { status: 204, body: undefined } : { status, body };
  }

  if (!isRecord(body)) {
    return { status, body };
  }

  const error = isLogin ? toAuthError({ status, body }) : body;
  const { status: mappedStatus, code, message, details } = toSupabaseError({ error, status });

  return { status: mappedStatus, body: { code, message, details } };
}
