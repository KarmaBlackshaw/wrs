import {
  createClient,
  FunctionsHttpError,
  isAuthRetryableFetchError,
  type AuthError,
  type PostgrestSingleResponse,
  type SupabaseClient,
} from "@supabase/supabase-js";
import { START_LOCATION } from "vue-router";

import { ROUTES, type TDatabase } from "@/types";
import { router } from "@/lib/router";
import { isQueued, QueuedError } from "@/lib/api/apiError";
import { toSupabaseError } from "@/lib/api/supabase/error";
import { sendRpc } from "@/lib/offlineRpc";
import { AUTH_STORAGE_KEY } from "@/constants/auth";

const REQUEST_TIMEOUT_MS = 15_000;

const RPC_PATH = "/rest/v1/rpc/";

const REST_PATH = "/rest/v1/";

const FUNCTIONS_PATH = "/functions/v1/";

type TRequest<T> = PromiseLike<PostgrestSingleResponse<T>> & { abortSignal(signal: AbortSignal): PromiseLike<PostgrestSingleResponse<T>> };

const { VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY } = import.meta.env;

function readUrl(input: RequestInfo | URL) {
  if (input instanceof Request) {
    return input.url;
  }

  return input.toString();
}

function fetchWithWorkspace(input: RequestInfo | URL, init: RequestInit = {}) {
  const url = readUrl(input);
  const isFunction = url.includes(FUNCTIONS_PATH);

  if (!url.includes(REST_PATH) && !isFunction) {
    return fetch(input, init);
  }

  const headers = new Headers(init.headers);
  const { activeWorkspace } = useAuthStore();

  if ((url.includes(RPC_PATH) || isFunction) && activeWorkspace != null) {
    headers.set("x-workspace", activeWorkspace);
  }

  if (isFunction) {
    return fetch(input, { ...init, headers });
  }

  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const signal = init.signal != null ? AbortSignal.any([init.signal, timeout]) : timeout;
  const send = () => fetch(input, { ...init, headers, signal });
  const { pathname } = new URL(url);

  if (!pathname.includes(RPC_PATH)) {
    return send();
  }

  return sendRpc({ fn: pathname.slice(pathname.indexOf(RPC_PATH) + RPC_PATH.length), body: init.body, workspace: activeWorkspace, send });
}

let client: SupabaseClient<TDatabase, "api"> | undefined;

export function getSupabase() {
  client ??= createClient<TDatabase, "api">(VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY, {
    db: { schema: "api" },
    auth: { storageKey: AUTH_STORAGE_KEY },
    global: { fetch: fetchWithWorkspace },
  });

  return client;
}

async function forceLogout() {
  const { error } = await getSupabase().auth.getUser();

  if (error != null && isAuthRetryableFetchError(error)) {
    return toSupabaseError({ error, status: 0 });
  }

  const authStore = useAuthStore();
  const currentRoute = router.currentRoute.value;

  await authStore.logout({ isForced: true });

  if (currentRoute !== START_LOCATION && currentRoute.path !== ROUTES.LOGIN) {
    await router.push({ path: ROUTES.LOGIN, query: { redirect: currentRoute.fullPath } });
  }

  return undefined;
}

async function raise({ error, status }: { error: unknown; status: number }): Promise<never> {
  if (isQueued(error)) {
    throw new QueuedError();
  }

  const apiError = toSupabaseError({ error, status });

  if (apiError.status === 401 && apiError.code === "unauthorized") {
    const networkError = await forceLogout();

    throw networkError ?? apiError;
  }

  throw apiError;
}

export async function unwrap<T>(request: TRequest<T>, signal?: AbortSignal) {
  const pending = signal != null ? request.abortSignal(signal) : request;
  const { data, error, status } = await pending;

  if (error != null) {
    return raise({ error, status });
  }

  return data;
}

export async function unwrapStorage<T>(request: PromiseLike<{ data: T; error: null } | { data: null; error: Error }>) {
  const { data, error } = await request;

  if (error != null || data == null) {
    return raise({ error, status: 0 });
  }

  return data;
}

export async function unwrapAuth<T>(request: PromiseLike<{ data: T; error: null } | { data: unknown; error: AuthError }>) {
  const { data, error } = await request;

  if (error != null) {
    throw toSupabaseError({ error, status: error.status ?? 0 });
  }

  return data;
}

export async function unwrapFunction<T>(request: PromiseLike<{ data: T; error: null } | { data: null; error: Error }>) {
  const { data, error } = await request;

  if (error == null && data != null) {
    return data;
  }

  if (error instanceof FunctionsHttpError) {
    const body: unknown = await error.context.json().catch(() => ({}));

    return raise({ error: body, status: error.context.status });
  }

  return raise({ error, status: 0 });
}
