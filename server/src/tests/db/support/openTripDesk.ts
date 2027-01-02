import type { TWorkspace } from "@wrs/contract/auth";
import type { TPortedRpcName } from "@wrs/contract/rpc/index";
import { logInCookies } from "./logInCookies.ts";
import { openSeededApp } from "./openSeededApp.ts";
import { readEmployeeId } from "./readEmployeeId.ts";

const WORKSPACES = { owner: "owner", cashier: "cashier", multi: "cashier", rider1: "rider", rider2: "rider", washer: "staff" } as const;

export type TTripUser = keyof typeof WORKSPACES;

type TSendOptions = { as?: TTripUser; fn: TPortedRpcName; payload?: object; workspace?: TWorkspace };

export const openTripDesk = async () => {
  const { app, db, close } = await openSeededApp();
  const read = (username: TTripUser) => readEmployeeId({ db, username });

  const ids = {
    owner: await read("owner"),
    cashier: await read("cashier"),
    multi: await read("multi"),
    rider1: await read("rider1"),
    rider2: await read("rider2"),
    washer: await read("washer"),
  };

  const sessions = new Map<TTripUser, Record<string, string>>();

  const logIn = async (...users: TTripUser[]) => {
    for (const username of users) {
      const cookies = await logInCookies({ app, username });
      sessions.set(username, cookies);
    }
  };

  const send = async ({ as = "owner", fn, payload = {}, workspace = WORKSPACES[as] }: TSendOptions) => {
    const response = await app.inject({
      method: "POST",
      url: `/api/rpc/${fn}`,
      payload,
      cookies: sessions.get(as),
      headers: { "x-workspace": workspace },
    });

    return response;
  };

  return { app, db, close, ids, logIn, send };
};
