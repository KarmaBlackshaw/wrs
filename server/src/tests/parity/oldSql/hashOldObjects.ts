import type { TOldObject } from "../types.ts";
import { toObjectKey } from "./toObjectKey.ts";
import { toSha256 } from "./toSha256.ts";

export const hashOldObjects = (objects: readonly TOldObject[]): Record<string, string> =>
  Object.fromEntries(objects.map((object) => [toObjectKey(object), toSha256(object.source)]));
