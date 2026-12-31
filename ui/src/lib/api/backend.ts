import type { TLoginBody } from "@wrs/contract/auth";
import type { TReceiptScan } from "@wrs/contract/receipt";

import { nodeBackend } from "@/lib/api/node/backend";
import { supabaseBackend } from "@/lib/api/supabase/backend";
import type { TRpcInput, TRpcName, TSession } from "@/types";

export type TBackend = {
  rpc: (call: { fn: TRpcName; args: TRpcInput<TRpcName>; signal?: AbortSignal }) => Promise<unknown>;
  login: (body: TLoginBody) => Promise<{ session?: TSession }>;
  getSession: () => Promise<{ session?: TSession; isUnconfirmed: boolean }>;
  onSessionChange: (handlers: { onSession: (session: TSession) => void; onSignedOut: () => void }) => void;
  signOut: (clearState: () => void) => Promise<void>;
  putFileObject: (upload: { id: string; file: Blob }) => Promise<unknown>;
  getFileBlob: (id: string) => Promise<Blob>;
  removeFile: (id: string) => Promise<unknown>;
  scanReceipt: (fileId: string) => Promise<TReceiptScan>;
};

export const backend: TBackend = import.meta.env.VITE_BACKEND === "node" ? nodeBackend : supabaseBackend;
