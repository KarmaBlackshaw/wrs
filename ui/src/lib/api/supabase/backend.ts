import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import type { TReceiptScan } from "@wrs/contract/receipt";

import type { TBackend } from "@/lib/api/backend";
import { getSupabase, unwrap, unwrapAuth, unwrapFunction, unwrapStorage } from "@/lib/api/supabase/client";

export const supabaseBackend: TBackend = {
  rpc: ({ fn, args, signal }) => unwrap(getSupabase().rpc(fn, args), signal),

  login: ({ username, password }) => unwrapAuth(getSupabase().auth.signInWithPassword({ email: usernameEmail(username), password })),

  getSession: async () => {
    const { data, error } = await getSupabase().auth.getSession();

    return { session: data.session ?? undefined, isUnconfirmed: error != null && isAuthRetryableFetchError(error) };
  },

  onSessionChange: ({ onSession, onSignedOut }) => {
    getSupabase().auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") {
        onSignedOut();

        return;
      }

      if (session != null) {
        onSession(session);
      }
    });
  },

  signOut: async (clearState) => {
    clearState();

    const { error } = await getSupabase().auth.signOut({ scope: "local" });

    if (error != null) {
      console.error(error);
    }
  },

  putFileObject: ({ id, file }) => unwrapStorage(getSupabase().storage.from("files").upload(id, file, { contentType: file.type, upsert: false })),

  getFileBlob: (id) => unwrapStorage(getSupabase().storage.from("files").download(id)),

  removeFile: (id) => unwrapStorage(getSupabase().storage.from("files").remove([id])),

  scanReceipt: (fileId) => unwrapFunction(getSupabase().functions.invoke<TReceiptScan>("scan-receipt", { body: { fileId } })),
};
