import { rpcContract, type TPortedRpcName } from "@wrs/contract/rpc/index";
import { closeDrawer } from "../domain/drawer/closeDrawer.ts";
import { getCurrentDrawer } from "../domain/drawer/getCurrentDrawer.ts";
import { listDrawerSessions } from "../domain/drawer/listDrawerSessions.ts";
import { openDrawer } from "../domain/drawer/openDrawer.ts";
import { defineRpc, type TRpcEntry } from "./defineRpc.ts";

export const drawerRpc = {
  open_drawer: defineRpc(rpcContract.open_drawer, {
    access: { kind: "anyOf", permissions: ["sales.counter"] },
    handle: openDrawer,
  }),
  close_drawer: defineRpc(rpcContract.close_drawer, {
    access: { kind: "anyOf", permissions: ["sales.counter"] },
    handle: closeDrawer,
  }),
  get_current_drawer: defineRpc(rpcContract.get_current_drawer, {
    access: { kind: "anyOf", permissions: ["sales.counter"] },
    handle: getCurrentDrawer,
  }),
  list_drawer_sessions: defineRpc(rpcContract.list_drawer_sessions, {
    access: { kind: "anyOf", permissions: ["sales.view"] },
    handle: listDrawerSessions,
  }),
} satisfies Partial<Record<TPortedRpcName, TRpcEntry>>;
