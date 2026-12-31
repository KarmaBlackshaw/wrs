import type { TDifference, TJson, TRowDiff } from "../types.ts";

export type TSide = { kind: "ok" | "error"; response: TJson; rows: TRowDiff[] };
export type TSides = { oracle: TSide; node: TSide };
export type TMaskTime = { fn: string; side: TSide; times: readonly (readonly string[])[] };
export type TIdDocument = { value: TJson; ids: ReadonlySet<string> };
export type TIdLabels = ReadonlyMap<string, string>;
export type TLabelledDocuments = { documents: TIdDocument[]; labels: TIdLabels };
export type TRowPairs = { pairs: { oracle: TRowDiff; node: TRowDiff }[]; missing: TRowDiff[]; extra: TRowDiff[] };
export type TValueComparison = { path: string; oracle: TJson | undefined; node: TJson | undefined };
export type TFindings = { differences: TDifference[]; notes: string[] };
