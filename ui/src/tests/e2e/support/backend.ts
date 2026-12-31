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

export function filePathOrSkip(id?: string) {
  test.skip(IS_NODE, "The Node server has no file routes until PR 09");

  return id != null ? `/storage/v1/object/files/${id}` : "/storage/v1/object/files";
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
