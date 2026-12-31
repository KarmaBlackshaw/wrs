import type { z } from "zod";
import type { TJson } from "../types.ts";
import { toManyDecimals } from "./toManyDecimals.ts";

type TNumberOptions = { leaves: readonly z.core.JSONSchema.JSONSchema[]; value: TJson | undefined };

export const toNumberChanges = ({ leaves, value }: TNumberOptions): { change: string; value: TJson }[] => {
  const isNumeric = leaves.some(({ type }) => type === "integer" || type === "number");
  const decimalLeaf = leaves.find(({ type }) => type === "number");

  return [
    ...(isNumeric ? [{ change: "zero", value: 0 }] : []),
    ...(decimalLeaf ? [{ change: "many decimals", value: toManyDecimals({ leaf: decimalLeaf, value }) }] : []),
  ];
};
