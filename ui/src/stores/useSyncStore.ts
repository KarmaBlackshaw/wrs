import cloneDeep from "lodash/cloneDeep";
import type { TFile } from "@wrs/contract/file";
import { FILE_MIMES } from "@wrs/contract/rules/fileMimes";
import type { TOfflineFunctions, TSyncOp } from "@wrs/contract/sync";

import { ApiError, QueuedError } from "@/lib/api/apiError";
import { openOfflineDb, type TConflictRecord, type TOutboxRecord, type TOutboxState } from "@/lib/offlineDb";
import { createFile, putFileObject } from "@/services/file";
import { getOfflineFunctions, pullSnapshot, pushOps } from "@/services/sync";

type TSyncOpDraft = TSyncOp extends infer TOp ? (TOp extends TSyncOp ? Omit<TOp, "opId" | "occurredAt"> & { opId?: string } : never) : never;

type TOfflineDb = Awaited<ReturnType<typeof openOfflineDb>>;

const BATCH_SIZE = 50;
const RETRY_MS = 30_000;
const PULL_MS = 60_000;
const OUTDATED_APP_MESSAGE = "Update the app";

const FILE_TYPE_NOT_ALLOWED = new ApiError({
  status: 422,
  code: "file.type_not_allowed",
  message: "Only images (PNG, JPEG, WebP, HEIC) and PDFs can be uploaded.",
});

function toOp({ seq, state, lastError, settledAt, ...op }: TOutboxRecord): TSyncOp {
  return op;
}

function isNetworkError(error: unknown) {
  return error instanceof ApiError && error.code === "network";
}

export const useSyncStore = defineStore("sync", () => {
  const auth = useAuthStore();
  const rider = useRiderStore();
  const isOnline = useOnline();

  const functions = useLocalStorage<TOfflineFunctions>("wrs-offline-functions", { reads: [], writes: [] });
  const outbox = ref<TOutboxRecord[]>([]);
  const conflicts = ref<TConflictRecord[]>([]);
  const isSyncing = ref(false);
  const isReachable = ref(true);
  const revision = ref(0);

  const isRider = computed(() => auth.activeWorkspace === "rider");
  const isConnected = computed(() => isOnline.value && isReachable.value);
  const pending = computed(() => outbox.value.filter(({ settledAt }) => settledAt == null));
  const hasQueuedChanges = computed(() => pending.value.some(({ state }) => state !== "failed"));
  const failedCount = computed(() => pending.value.filter(({ state }) => state === "failed").length);
  const rejected = computed(() => conflicts.value.filter(({ op }) => op.kind === "rpc.call"));
  const sentToOwner = computed(() => conflicts.value.filter(({ op }) => op.kind !== "rpc.call"));

  const status = computed(() => {
    if (!isConnected.value) {
      return "offline";
    }

    if (failedCount.value > 0 || rejected.value.length > 0) {
      return "failed";
    }

    if (isSyncing.value) {
      return "syncing";
    }

    if (pending.value.length > 0) {
      return "pending";
    }

    return sentToOwner.value.length > 0 ? "conflict" : "synced";
  });

  function kindOf(fn: string) {
    if (functions.value.reads.includes(fn)) {
      return "read";
    }

    return functions.value.writes.includes(fn) ? "write" : undefined;
  }

  function markReachable(isNowReachable: boolean) {
    isReachable.value = isNowReachable;
  }

  async function refreshFunctions() {
    try {
      const manifest = await getOfflineFunctions();

      functions.value = manifest;
    } catch (error) {
      console.error(error);
    }
  }

  async function loadOutbox(db: TOfflineDb) {
    const [records, conflictRecords] = await Promise.all([db.getAllFromIndex("outbox", "seq"), db.getAll("conflicts")]);

    outbox.value = records;
    conflicts.value = conflictRecords;
  }

  async function setState({ db, records, state, lastError }: { db: TOfflineDb; records: TOutboxRecord[]; state: TOutboxState; lastError?: string }) {
    const tx = db.transaction("outbox", "readwrite");

    await Promise.all([...records.map((record) => tx.store.put({ ...record, state, lastError })), tx.done]);
  }

  async function uploadFiles(db: TOfflineDb) {
    const files = await db.getAll("files");

    for (const { id, blob } of files) {
      try {
        await putFileObject({ id, file: blob });
      } catch (error) {
        const isAlreadyUploaded = error instanceof ApiError && error.status === 409;

        if (!isAlreadyUploaded) {
          throw error;
        }
      }

      await db.delete("files", id);
    }
  }

  async function pushBatch(db: TOfflineDb) {
    const unsettled = (await db.getAllFromIndex("outbox", "seq")).filter(({ settledAt }) => settledAt == null);
    const firstFailed = unsettled.findIndex(({ state }) => state === "failed");
    const batch = (firstFailed === -1 ? unsettled : unsettled.slice(0, firstFailed)).filter(({ state }) => state === "pending").slice(0, BATCH_SIZE);

    if (batch.length === 0) {
      return false;
    }

    await setState({ db, records: batch, state: "sending" });

    try {
      const { results } = await pushOps({ ops: batch.map(toOp) });
      const settled = new Map(results.map((result) => [result.opId, result]));
      const settledAt = new Date().toISOString();
      const tx = db.transaction(["outbox", "conflicts"], "readwrite");

      isReachable.value = true;

      await Promise.all([
        ...batch.map((record) => {
          const result = settled.get(record.opId);

          if (result == null) {
            return tx.objectStore("outbox").put({ ...record, state: "pending" });
          }

          const settle =
            record.kind === "rpc.call"
              ? tx.objectStore("outbox").delete(record.opId)
              : tx.objectStore("outbox").put({ ...record, state: "pending", settledAt });

          if (result.status === "conflict") {
            return Promise.all([
              settle,
              tx.objectStore("conflicts").put({
                opId: record.opId,
                op: toOp(record),
                codes: result.codes ?? [],
                conflictId: result.conflictId,
                message: result.message,
              }),
            ]);
          }

          return settle;
        }),
        tx.done,
      ]);

      revision.value += 1;

      return settled.size === batch.length;
    } catch (error) {
      const isOutdatedApp = error instanceof ApiError && error.status === 400;

      if (isNetworkError(error)) {
        isReachable.value = false;
      }

      await setState({ db, records: batch, state: isOutdatedApp ? "failed" : "pending", lastError: isOutdatedApp ? OUTDATED_APP_MESSAGE : undefined });
      throw error;
    }
  }

  function withSyncLock(task: () => Promise<void>) {
    if (navigator.locks == null) {
      return task();
    }

    return navigator.locks.request("wrs-sync", task);
  }

  async function pullUnlocked(db: TOfflineDb) {
    if (!isRider.value) {
      return;
    }

    const [record] = await db.getAll("snapshot");
    const isFresh = record != null && isSameManilaDay(record.syncedAt, Date.now());
    const requestedAt = new Date().toISOString();
    const snapshot = await pullSnapshot(isFresh ? record.cursor : undefined);

    await rider.applySnapshot({ snapshot, requestedAt });

    const reflected = (await db.getAll("outbox")).filter(({ settledAt }) => settledAt != null && settledAt <= requestedAt);
    const tx = db.transaction("outbox", "readwrite");

    await Promise.all([...reflected.map(({ opId }) => tx.store.delete(opId)), tx.done]);
    await loadOutbox(db);
  }

  async function pull() {
    try {
      const db = await openOfflineDb();

      await withSyncLock(() => pullUnlocked(db));
    } catch (error) {
      console.error(error);
    }
  }

  async function flush() {
    if (!isOnline.value) {
      return;
    }

    try {
      const db = await openOfflineDb();

      await withSyncLock(async () => {
        isSyncing.value = true;

        try {
          const orphans = (await db.getAllFromIndex("outbox", "seq")).filter(({ state, settledAt }) => state === "sending" && settledAt == null);

          await setState({ db, records: orphans, state: "pending" });
          await uploadFiles(db);

          let hasMore = true;

          while (hasMore) {
            hasMore = await pushBatch(db);
          }

          await pullUnlocked(db);
        } catch (error) {
          console.error(error);
        } finally {
          await loadOutbox(db);
          isSyncing.value = false;
        }
      });
    } catch (error) {
      console.error(error);
    }
  }

  async function enqueue({ opId, ...draft }: TSyncOpDraft) {
    const db = await openOfflineDb();
    const tx = db.transaction("outbox", "readwrite");
    const last = await tx.store.index("seq").openCursor(null, "prev");

    await Promise.all([
      tx.store.add({
        ...cloneDeep(draft),
        opId: opId ?? crypto.randomUUID(),
        occurredAt: new Date().toISOString(),
        seq: (last?.value.seq ?? 0) + 1,
        state: "pending",
      }),
      tx.done,
    ]);

    await loadOutbox(db);
    void flush();
  }

  function toLocalFile({ id, file }: { id: string; file: File }): TFile {
    const mime = FILE_MIMES.find((option) => option === file.type);
    const me = auth.me;

    if (mime == null || me == null) {
      throw FILE_TYPE_NOT_ALLOWED;
    }

    return { id, originalName: file.name, mime, size: file.size, uploadedBy: me.id, uploadedByName: fullName(me), createdAt: new Date().toISOString() };
  }

  async function keepFile({ id, file }: { id: string; file: File }) {
    const db = await openOfflineDb();

    await db.put("files", { id, blob: file });
    await enqueue({ kind: "rpc.call", payload: { fn: "create_file", args: { body: { id, originalName: file.name } }, workspace: auth.activeWorkspace } });
  }

  async function sendFile({ id, file }: { id: string; file: File }) {
    if (!isConnected.value || hasQueuedChanges.value) {
      return false;
    }

    try {
      await putFileObject({ id, file });

      return true;
    } catch (error) {
      if (!isNetworkError(error)) {
        throw error;
      }

      isReachable.value = false;

      return false;
    }
  }

  async function uploadFile(file: File) {
    const id = crypto.randomUUID();
    const localFile = toLocalFile({ id, file });
    const isSent = await sendFile({ id, file });

    if (!isSent) {
      await keepFile({ id, file });

      return localFile;
    }

    try {
      const created = await createFile({ id, originalName: file.name });

      return created;
    } catch (error) {
      if (error instanceof QueuedError) {
        return localFile;
      }

      throw error;
    }
  }

  async function removeQueued(db: TOfflineDb, opId: string) {
    const record = (await db.get("outbox", opId)) ?? (await db.get("conflicts", opId))?.op;

    if (record?.kind === "rpc.call" && record.payload.fn === "create_file") {
      const { body } = record.payload.args;
      const fileId = typeof body === "object" && body != null && "id" in body && typeof body.id === "string" ? body.id : undefined;

      if (fileId != null) {
        await db.delete("files", fileId);
      }
    }

    const tx = db.transaction(["outbox", "conflicts"], "readwrite");

    await Promise.all([tx.objectStore("outbox").delete(opId), tx.objectStore("conflicts").delete(opId), tx.done]);
  }

  async function discard(opId: string) {
    const db = await openOfflineDb();

    await removeQueued(db, opId);
    await loadOutbox(db);
  }

  async function retry(opId: string) {
    const db = await openOfflineDb();
    const failed = await db.get("outbox", opId);

    if (failed != null) {
      await setState({ db, records: [failed], state: "pending" });
      await loadOutbox(db);
      void flush();

      return;
    }

    const tx = db.transaction("conflicts", "readwrite");
    const conflict = await tx.store.get(opId);

    if (conflict?.op.kind !== "rpc.call") {
      await tx.done;

      return;
    }

    await tx.store.delete(opId);
    await tx.done;
    await enqueue({ kind: "rpc.call", payload: conflict.op.payload });
  }

  const retryTimer = useIntervalFn(
    () => {
      if (pending.value.some(({ state }) => state === "pending") || !isReachable.value) {
        void refreshFunctions();
        void flush();
      }
    },
    RETRY_MS,
    { immediate: false }
  );

  const pullTimer = useIntervalFn(
    () => {
      if (isConnected.value) {
        void pull();
      }
    },
    PULL_MS,
    { immediate: false }
  );

  let stopOnlineWatch: (() => void) | undefined;
  let isStarted = false;

  async function start() {
    isStarted = true;

    const db = await openOfflineDb();

    await Promise.all([isRider.value ? rider.hydrate() : undefined, loadOutbox(db), refreshFunctions()]);
    await setState({ db, records: pending.value.filter(({ state }) => state === "failed"), state: "pending" });
    await loadOutbox(db);

    if (!isStarted) {
      return;
    }

    stopOnlineWatch ??= watch(isConnected, (isNowConnected) => {
      if (isNowConnected) {
        revision.value += 1;
        void flush();
      }
    });

    retryTimer.resume();

    if (isRider.value) {
      pullTimer.resume();
    }

    await flush();
  }

  function stop() {
    isStarted = false;
    stopOnlineWatch?.();
    stopOnlineWatch = undefined;
    retryTimer.pause();
    pullTimer.pause();
  }

  return {
    isOnline,
    isConnected,
    status,
    outbox,
    pending,
    failedCount,
    conflicts,
    rejected,
    sentToOwner,
    hasQueuedChanges,
    revision,
    kindOf,
    markReachable,
    discard,
    retry,
    enqueue,
    uploadFile,
    flush,
    pull,
    start,
    stop,
  };
});
