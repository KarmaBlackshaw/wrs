import type { TReceiptScan } from "@wrs/contract/receipt";
import { FILE_MIMES } from "@wrs/contract/rules/fileMimes";
import { MAX_FILE_BYTES } from "@wrs/contract/rules/fileLimits";

import { ApiError, isRecord, networkError } from "@/lib/api/apiError";
import type { TBackend } from "@/lib/api/backend";
import { postJson, readAnswer, readBlob, sendRequest, toJsonHeaders } from "@/lib/api/node/http";
import { sendRpc } from "@/lib/offlineRpc";

const SESSION_CHANNEL = "wrs-session";

const SIGNED_OUT_MESSAGE = "signed-out";

let channel: BroadcastChannel | undefined;
let notifySignedOut: (() => void) | undefined;

function isUnauthorized(error: unknown) {
  return error instanceof ApiError && error.status === 401 && error.code === "unauthorized";
}

function isReceiptScan(value: unknown): value is TReceiptScan {
  if (!isRecord(value)) {
    return false;
  }

  const { merchant, date, total, tax } = value;
  const areTexts = [merchant, date].every((field) => field === null || typeof field === "string");
  const areAmounts = [total, tax].every((field) => field === null || typeof field === "number");

  return areTexts && areAmounts;
}

async function signOutOnExpiry<T>(request: () => Promise<T>): Promise<T> {
  const auth = useAuthStore();
  const employeeId = auth.me?.id;

  try {
    const data = await request();

    return data;
  } catch (caught) {
    if (isUnauthorized(caught) && employeeId != null && auth.me?.id === employeeId) {
      notifySignedOut?.();
      channel?.postMessage(SIGNED_OUT_MESSAGE);
    }

    throw caught;
  }
}

export const nodeBackend: TBackend = {
  rpc: async ({ fn, args, signal }) => {
    const body = JSON.stringify(args);
    const auth = useAuthStore();
    const workspace = auth.activeWorkspace;
    const send = () => postJson({ path: `/api/rpc/${fn}`, body, workspace, signal });
    const data = await signOutOnExpiry(() => readAnswer(() => sendRpc({ fn, body, workspace, send })));

    return data;
  },

  login: async ({ username, password }) => {
    await readAnswer(() => postJson({ path: "/api/auth/login", body: JSON.stringify({ username, password }) }));

    return {};
  },

  getSession: async () => ({ isUnconfirmed: true }),

  onSessionChange: ({ onSignedOut }) => {
    notifySignedOut = onSignedOut;
    channel = new BroadcastChannel(SESSION_CHANNEL);
    channel.onmessage = () => onSignedOut();
  },

  signOut: async (clearState) => {
    try {
      await readAnswer(() => postJson({ path: "/api/auth/logout", body: "{}" }));
    } catch (caught) {
      if (!isUnauthorized(caught)) {
        throw caught;
      }
    }

    clearState();
    channel?.postMessage(SIGNED_OUT_MESSAGE);
  },

  putFileObject: async ({ id, file }) => {
    if (file.size > MAX_FILE_BYTES) {
      throw new ApiError({ status: 422, code: "file.too_large", message: "The file is larger than 10 MB." });
    }

    const headers = new Headers({ "content-type": file.type });
    const data = await signOutOnExpiry(() => readAnswer(() => sendRequest({ path: `/api/files/${id}`, method: "POST", headers, body: file })));

    return data;
  },

  getFileBlob: async (id) => {
    const blob = await signOutOnExpiry(() => readBlob(() => sendRequest({ path: `/api/files/${id}`, method: "GET" })));
    const type = FILE_MIMES.find((mime) => mime === blob.type) ?? "application/octet-stream";

    return new Blob([blob], { type });
  },

  removeFile: async (id) => {
    const data = await signOutOnExpiry(() => readAnswer(() => sendRequest({ path: `/api/files/${id}`, method: "DELETE" })));

    return data;
  },

  scanReceipt: async (fileId) => {
    const auth = useAuthStore();
    const headers = toJsonHeaders(auth.activeWorkspace);
    const body = JSON.stringify({ fileId });
    const send = () => sendRequest({ path: "/api/receipts/scan", method: "POST", headers, body });
    const data = await signOutOnExpiry(() => readAnswer(send));

    if (!isReceiptScan(data)) {
      throw networkError();
    }

    return data;
  },
};
