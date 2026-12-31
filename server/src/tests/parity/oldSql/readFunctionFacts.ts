import type { TFunctionFacts, TOldObject } from "../types.ts";
import { closureOf } from "./closureOf.ts";
import { hashOldObjects } from "./hashOldObjects.ts";
import { isLockingObject } from "./isLockingObject.ts";
import { readErrorCodes } from "./readErrorCodes.ts";
import { readPermissions } from "./readPermissions.ts";
import { toSha256 } from "./toSha256.ts";

export const readFunctionFacts = ({ fn, objects }: { fn: string; objects: readonly TOldObject[] }): TFunctionFacts => {
  const name = `api.${fn}`;
  const ownClosure = closureOf({ name, objects, isCallApiFollowed: false });
  const wholeClosure = closureOf({ name, objects, isCallApiFollowed: true });
  const { codes, unreadableSites, raiseSites } = readErrorCodes(ownClosure);
  const hashes = Object.entries(hashOldObjects(wholeClosure)).map(([key, hash]) => `${key} ${hash}`);

  return {
    ...readPermissions({ closure: ownClosure, objects }),
    requiredCodes: codes,
    unreadableSites,
    raiseSites,
    isLocking: ownClosure.some(isLockingObject),
    closureHash: toSha256(hashes.sort().join("\n")),
  };
};
