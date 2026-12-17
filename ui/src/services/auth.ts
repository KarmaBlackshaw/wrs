import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import type { TLoginBody } from "@wrs/contract/auth";

import { supabase, unwrap, unwrapAuth } from "@/lib/supabase";

export function login({ username, password }: TLoginBody) {
  return unwrapAuth(supabase.auth.signInWithPassword({ email: usernameEmail(username), password }));
}

export function getMe() {
  return unwrap(supabase.rpc("get_me"));
}

export function getSession() {
  return supabase.auth.getSession();
}

export function onAuthStateChange(callback: (event: AuthChangeEvent, session: Session | null) => void) {
  return supabase.auth.onAuthStateChange(callback);
}

export function signOut() {
  return supabase.auth.signOut({ scope: "local" });
}
