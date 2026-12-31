import type { TOldObject } from "../types.ts";
import { blankSql } from "./blankSql.ts";
import { isApiWrite } from "./isApiWrite.ts";
import { toFollowedText } from "./toFollowedText.ts";

type TClosureOptions = { name: string; objects: readonly TOldObject[]; isCallApiFollowed: boolean };

const CALL_API = "app.call_api";
const TABLE_READERS = new Set(["app.attachment_record_access", "app.require_exists"]);
const REFERENCE_PATTERN = /(?<![\w.])(app|api|public)\s*\.\s*([a-z_]\w*)/gi;
const EXECUTE_PATTERN = /\bexecute\b/i;

export const closureOf = ({ name, objects, isCallApiFollowed }: TClosureOptions): TOldObject[] => {
  const objectsByName = Map.groupBy(objects, (object) => object.name);
  const closure = new Set<TOldObject>();

  const readDynamicTargets = (object: TOldObject) => {
    if (object.name === CALL_API) {
      return isCallApiFollowed ? objects.filter(isApiWrite) : [];
    }

    if (TABLE_READERS.has(object.name)) {
      return objects.filter(({ kind }) => kind === "table");
    }

    throw new Error(`${object.name} runs dynamic SQL and is not on the list of where it can go`);
  };

  const readTargets = (object: TOldObject) => {
    const { code } = blankSql(toFollowedText(object));

    const named = [...code.matchAll(REFERENCE_PATTERN)].flatMap(([, schema, target]) => {
      const reference = `${schema}.${target}`.toLowerCase();
      const found = objectsByName.get(reference);

      if (!found) {
        throw new Error(`${object.name} names ${reference}, which matches no old object`);
      }

      return found;
    });

    const isDynamic = object.kind === "function" && EXECUTE_PATTERN.test(code);

    return isDynamic ? [...named, ...readDynamicTargets(object)] : named;
  };

  const start = objectsByName.get(name);

  if (!start) {
    throw new Error(`${name} matches no old object`);
  }

  const pending = [...start];

  for (const object of pending) {
    if (closure.has(object)) {
      continue;
    }

    closure.add(object);
    pending.push(...readTargets(object));
  }

  return [...closure];
};
