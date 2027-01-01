import type { TWorkspace } from "@wrs/contract/auth";

import { isErrorCode, isQueued, isRecord, networkError, QueuedError, toEnvelopeError } from "@/lib/api/apiError";

const REQUEST_TIMEOUT_MS = 15_000;

const GATEWAY_STATUSES = new Set([502, 503, 504]);

export type TPostJson = { path: string; body: string; workspace?: TWorkspace; signal?: AbortSignal };

export type TSendRequest = { path: string; method: "GET" | "POST" | "DELETE"; headers?: Headers; body?: BodyInit; signal?: AbortSignal };

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

async function hasErrorCode(response: Response) {
  try {
    const text = await response.text();
    const body = parseJson(text);

    return isRecord(body) && isErrorCode(body.code);
  } catch {
    return false;
  }
}

export async function sendRequest({ path, method, headers, body, signal }: TSendRequest) {
  const response = await fetch(path, { method, headers, body, signal });

  if (GATEWAY_STATUSES.has(response.status)) {
    const isFromServer = await hasErrorCode(response.clone());

    if (!isFromServer) {
      throw new TypeError("The server did not answer.");
    }
  }

  return response;
}

export function toJsonHeaders(workspace?: TWorkspace) {
  const headers = new Headers({ "content-type": "application/json" });

  if (workspace != null) {
    headers.set("x-workspace", workspace);
  }

  return headers;
}

export async function postJson({ path, body, workspace, signal }: TPostJson) {
  const headers = toJsonHeaders(workspace);
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const response = await sendRequest({ path, method: "POST", headers, body, signal: signal != null ? AbortSignal.any([signal, timeout]) : timeout });

  return response;
}

async function receive(send: () => Promise<Response>) {
  try {
    const response = await send();
    const text = await response.text();

    return { status: response.status, isOk: response.ok, text };
  } catch {
    throw networkError();
  }
}

export async function readAnswer(send: () => Promise<Response>) {
  const { status, isOk, text } = await receive(send);

  if (status === 204) {
    return undefined;
  }

  const body = parseJson(text);

  if (isOk) {
    if (body === undefined) {
      throw networkError();
    }

    return body;
  }

  if (isQueued(body)) {
    throw new QueuedError();
  }

  throw toEnvelopeError({ body, status });
}

async function receiveBlob(send: () => Promise<Response>) {
  try {
    const response = await send();
    const isOk = response.ok;
    const blob = isOk ? await response.blob() : undefined;
    const text = isOk ? "" : await response.text();

    return { status: response.status, blob, text };
  } catch {
    throw networkError();
  }
}

export async function readBlob(send: () => Promise<Response>) {
  const { status, blob, text } = await receiveBlob(send);

  if (blob != null) {
    return blob;
  }

  const body = parseJson(text);

  if (isQueued(body)) {
    throw new QueuedError();
  }

  throw toEnvelopeError({ body, status });
}
