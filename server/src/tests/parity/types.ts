import type { TErrorCode, TErrorEnvelope } from "@wrs/contract/common";
import type { Transaction } from "kysely";
import type { z } from "zod";
import type { TDatabase } from "../../db/createDb.ts";

export type TJson = string | number | boolean | null | TJson[] | { [key: string]: TJson };
export type TJsonObject = { [key: string]: TJson };

export type TParityCall = { args: TJsonObject; actorId?: string; workspace?: string; now: Date; trx: Transaction<TDatabase> };
export type TParityHandler = { kind: "read" | "write" | "quote" | "push"; run: (call: TParityCall) => Promise<unknown> };
export type TParityTarget = ReadonlyMap<string, TParityHandler>;

export type TRowChange = { table: string; before: string | null; after: string | null };
export type TState = { hash: string; changes: TRowChange[] };
export type TSequences = Record<string, number | null>;

export type TCaseSource = "recorded" | "written" | "access" | "clock" | "generated";
export type TParityCase = {
  name: string;
  fn: string;
  source: TCaseSource;
  args: TJsonObject;
  actorId?: string;
  workspace?: string;
  now: string;
  stateHash: string;
  setup?: readonly string[];
  sequences: TSequences;
  recording?: TRecording;
  permission?: TPermissionChange;
};
export type TPermissionChange = { code: string; kept: "all but" | "only"; origin: string };
export type TRecording = {
  now: string;
  transactionTime: string;
  mode: string;
  outcome: TOutcome;
  changes: TRowChange[];
  hasOwnTriggers: boolean;
  hasOrphanLogin: boolean;
  oldError?: Pick<TRawError, "sqlstate" | "constraint">;
};

export type TRawError = { sqlstate: string; message: string; detail?: string; constraint?: string };
export type TRecordedCall = {
  file: string;
  fn: string;
  args: TJsonObject;
  actorId?: string;
  workspace?: string;
  now: string;
  transactionTime: string;
  mode: string;
  sequences: TSequences;
  hasOwnTriggers: boolean;
  hasOrphanLogin: boolean;
  isNested: boolean;
  stateHash: string;
  outcome: { kind: "ok"; result: TJson } | { kind: "error"; error: TRawError };
  changes: TRowChange[];
};
export type TRecordingResult = { states: ReadonlyMap<string, TState>; calls: TRecordedCall[] };

export type TOutcome = { kind: "ok"; result: TJson } | { kind: "error"; statusCode: number; body: TErrorEnvelope };
export type TCells = Record<string, string | null>;
export type TRowDiff = { table: string; key: string; before: TCells | null; after: TCells | null };
export type TLockMode = "key share" | "share" | "no key update" | "update";
export type TLock = { kind: "row"; table: string; key: string; mode: TLockMode } | { kind: "advisory"; key: string; mode: string };
export type TObservation = {
  outcome: TOutcome;
  rows: TRowDiff[];
  locks: TLock[];
  strayRows: TRowDiff[];
  isAborted: boolean;
  transactionTime: string;
};

export type TDifference = { path: string; oracle: string; node: string };
export type TPasswordMatcher = (candidate: { text: string; hash: string }) => Promise<boolean>;
export type TCompareSides = {
  fn: string;
  oracle: TObservation;
  node: TObservation;
  args: TJsonObject;
  knownIds: ReadonlySet<string>;
  times: { oracle: readonly (readonly string[])[]; node: readonly (readonly string[])[] };
  isPasswordMatch: TPasswordMatcher;
  argsSchema?: z.ZodType;
  resultSchema?: z.ZodType;
  isDerivedCase?: boolean;
  isLockChecked: boolean;
};
export type TCompareResult = { differences: TDifference[]; notes: string[] };

export type TTemplates = { oracle: string; node: string };
export type TMappedRows = Record<string, Record<string, TCells>>;
export type TAppliedState = { changes: TRowChange[]; notes: string[]; undo: () => Promise<void> };
export type TCaseResult = { parityCase: TParityCase; verdict: "passed" | "failed" | "unhandled"; differences: TDifference[]; notes: string[] };
export type TCaseRun = { parityCase: TParityCase; oldOutcome?: TOutcome; result?: TCaseResult; recordingDifference?: TCaseResult };
export type TRaceResult = { name: string; fn: string; hasWaited: boolean; differences: TDifference[]; notes: string[] };

export type TOldObject = { kind: "function" | "view" | "table" | "type" | "rows"; name: string; source: string };
export type TPermission = { code: string; workspace: string };
export type TPermissionFacts = { permissions: TPermission[]; unreadablePermissions: { site: string; isCallerCheck: boolean }[] };
export type TRaiseSite = { code: TErrorCode; message: string };
export type TFunctionFacts = TPermissionFacts & {
  requiredCodes: TErrorCode[];
  unreadableSites: string[];
  raiseSites: TRaiseSite[];
  isLocking: boolean;
  closureHash: string;
};

export type TFunctionReport = {
  fn: string;
  status: "ported" | "not ported" | "failed";
  hasHandler: boolean;
  reasons: string[];
  counts: Record<TCaseSource, { passed: number; failed: number; unhandled: number }>;
  missingCodes: string[];
  failures: TCaseResult[];
  notes: string[];
};
export type TParityReport = {
  functions: TFunctionReport[];
  drift: { object: string; change: "changed" | "new" | "missing"; functions: string[] }[];
  exemptions: (TExemption & { problem?: string })[];
  exclusions: (TExclusion & { problem?: string })[];
  ignoredKeys: (TIgnoredKey & { problem?: string })[];
  recordingDifferences: TCaseResult[];
  seconds: number;
};
export type TFunctionEvidence = TFunctionFacts & {
  fn: string;
  hasHandler: boolean;
  schema?: z.ZodType;
  hasArguments: boolean;
  hasBaseCase: boolean;
  runs: TCaseRun[];
  recorded: { name: string; grounds: TExclusionReasonKind[] }[];
  races: TRaceResult[];
};
export type TReportInput = {
  functions: TFunctionEvidence[];
  drift: TParityReport["drift"];
  exemptions: readonly TExemption[];
  exclusions: readonly TExclusion[];
  ignoredKeys: readonly TIgnoredKey[];
  hasProofFile: (proof: string) => boolean;
  isFullRun: boolean;
  seconds: number;
};

export type TWrittenCase = { name: string; args: TJsonObject; actorId?: string; workspace?: string; now?: string; setup?: readonly string[] };
export type TRaceCall = { fn: string; args: TJsonObject; actorId?: string; workspace?: string; now?: string };
export type TRace = { name: string; setup?: readonly string[]; first: TRaceCall; second: TRaceCall };
export type TFunctionCases = { args: z.ZodType; result: z.ZodType; cases: readonly TWrittenCase[]; races: readonly TRace[] };
export type TCasesByFunction = Readonly<Partial<Record<string, TFunctionCases>>>;

export type TExemption = { fn: string; code: TErrorCode; proof: string; reason: string; closureHash: string };
export type TExclusionReasonKind = "own_trigger" | "orphan_login";
export type TExclusion = { fn: string; caseName: string; reason: string } & (
  { reasonKind: "own_trigger"; coveredBy?: string } | { reasonKind: "orphan_login"; coveredBy: string }
);
export type TKeyCondition = { path: string; value: string | number | boolean | null };
export type TIgnoredKey = { fn: string; path: string; when?: TKeyCondition; reason: string; closureHash: string };
