import type { TLock, TLockMode } from "../types.ts";

const ROW_LOCK_MODES: readonly TLockMode[] = ["key share", "share", "no key update", "update"];
const ADVISORY_LOCK_MODES: readonly string[] = ["ShareLock", "ExclusiveLock"];

export const toLockStrengths = (locks: TLock[]) => {
  const strongest = new Map<string, { mode: string; strength: number }>();

  for (const lock of locks) {
    const path = lock.kind === "row" ? `locks ${lock.table} ${lock.key}` : `locks advisory ${lock.key}`;
    const strength = lock.kind === "row" ? ROW_LOCK_MODES.indexOf(lock.mode) : ADVISORY_LOCK_MODES.indexOf(lock.mode);

    if (strength === -1) {
      throw new Error(`Unknown lock mode "${lock.mode}" at ${path}`);
    }

    if (strength > (strongest.get(path)?.strength ?? -1)) {
      strongest.set(path, { mode: lock.mode, strength });
    }
  }

  return strongest;
};
