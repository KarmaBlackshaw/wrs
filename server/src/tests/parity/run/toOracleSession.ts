import type { TOracleSession } from "./types.ts";

type TOracleSessionOptions = { actorId?: string; workspace?: string; now: string; mode: string };

export const toOracleSession = ({ actorId, workspace, now, mode }: TOracleSessionOptions): TOracleSession => {
  const role = actorId == null ? "anon" : "authenticated";

  return {
    role,
    settings: {
      "request.jwt.claims": JSON.stringify(actorId == null ? {} : { sub: actorId, role }),
      "request.headers": JSON.stringify({ "x-workspace": workspace }),
      "wrs.now": now,
      "wrs.mode": mode,
    },
  };
};
