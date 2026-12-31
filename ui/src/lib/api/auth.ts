import type { TLoginBody } from "@wrs/contract/auth";

import { backend, type TBackend } from "@/lib/api/backend";

export function login(body: TLoginBody) {
  return backend.login(body);
}

export function getSession() {
  return backend.getSession();
}

export function onSessionChange(handlers: Parameters<TBackend["onSessionChange"]>[0]) {
  backend.onSessionChange(handlers);
}

export function signOut(clearState: () => void) {
  return backend.signOut(clearState);
}
