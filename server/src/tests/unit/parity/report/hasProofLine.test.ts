import { expect, it } from "vitest";
import { hasProofLine } from "../../../parity/report/hasProofLine.ts";

const root = new URL("./", import.meta.url);

it.each([
  { proof: "hasProofLine.test.ts:1", isProof: true },
  { proof: "hasProofLine.test.ts", isProof: false },
  { proof: "hasProofLine.test.ts:0", isProof: false },
  { proof: "hasProofLine.test.ts:9999", isProof: false },
  { proof: "gone.sql:1", isProof: false },
  { proof: "support:1", isProof: false },
])("$proof is a proof: $isProof", ({ proof, isProof }) => {
  expect(hasProofLine({ proof, root })).toBe(isProof);
});
