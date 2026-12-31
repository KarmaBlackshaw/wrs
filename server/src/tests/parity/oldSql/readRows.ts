import { z } from "zod";
import type { TOldObject } from "../types.ts";

const cellsSchema = z.record(z.string(), z.unknown());

export const readRows = (objects: readonly TOldObject[]) =>
  objects
    .filter(({ kind }) => kind === "rows")
    .flatMap(({ name, source }) => source.split("\n").map((line) => ({ name, cells: cellsSchema.parse(JSON.parse(line)) })));
