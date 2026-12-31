import type { TOldObject, TParityReport } from "../types.ts";
import { closureOf } from "./closureOf.ts";
import { hashOldObjects } from "./hashOldObjects.ts";
import { toMissingObject } from "./toMissingObject.ts";
import { toObjectKey } from "./toObjectKey.ts";

type TDrift = TParityReport["drift"];

const API_PREFIX = "api.";

export const checkDrift = ({ objects, hashes }: { objects: readonly TOldObject[]; hashes: Record<string, string> }): TDrift => {
  const liveHashes = hashOldObjects(objects);
  const missingKeys = Object.keys(hashes).filter((key) => liveHashes[key] == null);

  // A function may still name an object that is gone, so the gone ones take part in the closure.
  const knownObjects = [...objects, ...missingKeys.map(toMissingObject)];

  const reached = knownObjects
    .filter(({ kind, name }) => kind === "function" && name.startsWith(API_PREFIX))
    .map(({ name }) => {
      const closure = closureOf({ name, objects: knownObjects, isCallApiFollowed: true });

      return { fn: name.slice(API_PREFIX.length), keys: new Set(closure.map(toObjectKey)) };
    });

  const toDrift = (object: string, change: TDrift[number]["change"]) => ({
    object,
    change,
    functions: reached.filter(({ keys }) => keys.has(object)).map(({ fn }) => fn),
  });

  const liveDrift = Object.entries(liveHashes)
    .filter(([key, hash]) => hashes[key] !== hash)
    .map(([key]) => toDrift(key, hashes[key] == null ? "new" : "changed"));

  return [...liveDrift, ...missingKeys.map((key) => toDrift(key, "missing"))];
};
