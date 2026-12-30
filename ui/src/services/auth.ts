import { callRpc } from "@/lib/api/callRpc";

export { getSession, login, onSessionChange, signOut } from "@/lib/api/auth";

export function getMe() {
  return callRpc("get_me", {});
}
