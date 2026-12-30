import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import type { TLoginBody } from "@wrs/contract/auth";

import { supabase, unwrapAuth } from "@/lib/api/supabase";
import type { TSession } from "@/types";

export function login({ username, password }: TLoginBody): Promise<{ session: TSession }> {
  return unwrapAuth(supabase.auth.signInWithPassword({ email: usernameEmail(username), password }));
}

export async function getSession(): Promise<{ session?: TSession; isUnreachable: boolean }> {
  const { data, error } = await supabase.auth.getSession();

  return { session: data.session ?? undefined, isUnreachable: error != null && isAuthRetryableFetchError(error) };
}

export function onSessionChange({ onSession, onSignedOut }: { onSession: (session: TSession) => void; onSignedOut: () => void }) {
  supabase.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT") {
      onSignedOut();

      return;
    }

    if (session != null) {
      onSession(session);
    }
  });
}

export function signOut(): Promise<{ error: Error | null }> {
  return supabase.auth.signOut({ scope: "local" });
}
