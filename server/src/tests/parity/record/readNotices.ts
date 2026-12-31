import type { TRecordedCall, TRecordingResult, TState } from "../types.ts";
import { recorderNotice } from "./recorderNotice.ts";

type TReadNoticesOptions = { file: string; messages: readonly string[]; triggerCount: number };
type TOpenCall = { position: number; started: Omit<TRecordedCall, "outcome" | "changes"> };

export const readNotices = ({ file, messages, triggerCount }: TReadNoticesOptions): TRecordingResult => {
  const states = new Map<string, TState>();
  const open: TOpenCall[] = [];
  const ended: { position: number; call: TRecordedCall }[] = [];

  for (const [position, message] of messages.entries()) {
    const notice = recorderNotice.parse(JSON.parse(message));

    if (notice.kind === "state") {
      states.set(notice.hash, { hash: notice.hash, changes: notice.changes });
    } else if (notice.kind === "start") {
      const { kind, claims, headers, depth, triggerCount: triggersAtCall, ...rest } = notice;

      open.push({
        position,
        started: {
          ...rest,
          file,
          actorId: claims.sub,
          workspace: headers["x-workspace"],
          hasOwnTriggers: triggersAtCall > triggerCount,
          isNested: depth > 0,
        },
      });
    } else {
      const call = open.pop();

      if (!call) {
        throw new Error(`${file}: a call ended that never started`);
      }

      ended.push({ position: call.position, call: { ...call.started, outcome: notice.outcome, changes: notice.changes } });
    }
  }

  if (open.length > 0) {
    throw new Error(`${file}: no outcome for ${open.map(({ started }) => started.fn).join(", ")}`);
  }

  const calls = ended.sort((a, b) => a.position - b.position).map(({ call }) => call);

  return { states, calls };
};
