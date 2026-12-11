import type { TWorkspace } from "@wrs/contract/auth";
import type { TSyncOp } from "@wrs/contract/sync";

import { openOfflineDb } from "@/lib/offlineDb";
import { QUEUED_CODE } from "@/constants/sync";

type TRpcArgs = Extract<TSyncOp, { kind: "rpc.call" }>["payload"]["args"];

const JSON_HEADERS = { "content-type": "application/json" };

function isJsonObject(value: unknown): value is TRpcArgs {
  return typeof value === "object" && value != null && !Array.isArray(value);
}

function parseArgs(body: BodyInit | null | undefined) {
  if (typeof body !== "string" || body === "") {
    return {};
  }

  const parsed: unknown = JSON.parse(body);

  return isJsonObject(parsed) ? parsed : {};
}

function queuedResponse() {
  return new Response(JSON.stringify({ code: QUEUED_CODE }), { status: 503, headers: JSON_HEADERS });
}

async function readCached(key: string) {
  try {
    const db = await openOfflineDb();
    const record = await db.get("reads", key);

    return record != null ? new Response(record.body, { status: 200, headers: JSON_HEADERS }) : undefined;
  } catch (error) {
    console.error(error);

    return undefined;
  }
}

async function saveRead({ key, response }: { key: string; response: Response }) {
  try {
    const body = await response.clone().text();
    const db = await openOfflineDb();

    await db.put("reads", { key, body, savedAt: new Date().toISOString() });
  } catch (error) {
    console.error(error);
  }
}

async function sendRead({ key, send }: { key: string; send: () => Promise<Response> }) {
  const sync = useSyncStore();

  if (!sync.isOnline) {
    const cached = await readCached(key);

    if (cached == null) {
      throw new TypeError("Offline and nothing saved for this view.");
    }

    return cached;
  }

  try {
    const response = await send();

    sync.markReachable(true);

    if (response.ok) {
      void saveRead({ key, response });
    }

    return response;
  } catch (error) {
    if (!(error instanceof TypeError)) {
      throw error;
    }

    sync.markReachable(false);

    const cached = await readCached(key);

    if (cached == null) {
      throw error;
    }

    return cached;
  }
}

async function sendWrite({ fn, args, workspace, send }: { fn: string; args: TRpcArgs; workspace?: TWorkspace; send: () => Promise<Response> }) {
  const sync = useSyncStore();

  if (!sync.isOnline || sync.hasQueuedChanges) {
    await sync.enqueue({ kind: "rpc.call", payload: { fn, args, workspace } });

    return queuedResponse();
  }

  try {
    const response = await send();

    sync.markReachable(true);

    return response;
  } catch (error) {
    if (!(error instanceof TypeError)) {
      throw error;
    }

    sync.markReachable(false);
    await sync.enqueue({ kind: "rpc.call", payload: { fn, args, workspace } });

    return queuedResponse();
  }
}

export function sendRpc({
  fn,
  body,
  workspace,
  send,
}: {
  fn: string;
  body: BodyInit | null | undefined;
  workspace?: TWorkspace;
  send: () => Promise<Response>;
}) {
  const auth = useAuthStore();

  if (auth.me == null) {
    return send();
  }

  const sync = useSyncStore();
  const kind = sync.kindOf(fn);

  if (kind === "read") {
    return sendRead({ key: [workspace ?? "", fn, typeof body === "string" ? body : ""].join("|"), send });
  }

  if (kind === "write") {
    return sendWrite({ fn, args: parseArgs(body), workspace, send });
  }

  return send();
}
