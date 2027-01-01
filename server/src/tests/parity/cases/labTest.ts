import { rpcContract } from "@wrs/contract/rpc/index";
import type { TCasesByFunction, TJson, TJsonObject, TRaceCall } from "../types.ts";
import { AS_OWNER } from "./support/asOwner.ts";
import { WASHER_ID } from "./support/employeeIds.ts";
import { toFileRowStatement } from "./support/toFileRowStatement.ts";
import { toHolderStatements } from "./support/toHolderStatements.ts";
import { toLabTestStatement } from "./support/toLabTestStatement.ts";
import { toPageQueryCases } from "./support/toPageQueryCases.ts";
import { toReceiptFileId } from "./support/toReceiptFileId.ts";
import { toReceiptId } from "./support/toReceiptId.ts";
import { toReceiptStatements } from "./support/toReceiptStatements.ts";
import { toSettingStatement } from "./support/toSettingStatement.ts";

type TCaseOptions = { setup?: readonly string[]; actor?: typeof AS_OWNER; now?: string };

const NOW = "2026-06-15T04:00:00.000Z";
const BEFORE_MIDNIGHT = "2026-06-15T15:59:59.999Z";
const MIDNIGHT = "2026-06-15T16:00:00.000Z";

const toFileId = (n: number) => `00000000-0000-4000-a880-${String(n).padStart(12, "0")}`;

const CLEAR = ["delete from public.lab_tests", "delete from public.settings where key = 'labTest.reminderDays'"];

const FILES = [
  toFileRowStatement({ id: toFileId(1) }),
  toFileRowStatement({ id: toFileId(2), mime: "application/pdf" }),
  toFileRowStatement({ id: toFileId(3), uploadedBy: WASHER_ID }),
];

const toReminderStatement = (value: number, effectiveFrom = "2026-01-01T00:00:00.000Z") =>
  toSettingStatement({ key: "labTest.reminderDays", value, effectiveFrom });

const REMINDER = toReminderStatement(7);

const toCase = (name: string, args: TJsonObject, { setup = [], actor = AS_OWNER, now = NOW }: TCaseOptions = {}) => ({
  name,
  args,
  setup: [...CLEAR, ...FILES, ...setup],
  now,
  ...actor,
});

const BODY: TJsonObject = { type: "Bacteria", date: "2026-06-10", result: "Passed", fileId: toFileId(1), nextDue: "2026-07-15" };

const toCreateCase = (name: string, body: TJson, { setup = [REMINDER], ...options }: TCaseOptions = {}) => toCase(name, { body }, { setup, ...options });

const toChangedCase = (name: string, changes: TJsonObject, options?: TCaseOptions) => toCreateCase(name, { ...BODY, ...changes }, options);

const toExistingCase = (name: string, test: Parameters<typeof toLabTestStatement>[0]) =>
  toChangedCase(name, {}, { setup: [REMINDER, toLabTestStatement(test)] });

const toHolderActor = (workspace: string) => ({ actorId: WASHER_ID, workspace });

const HOLDERS = [
  { code: "inventory.logs", actor: toHolderActor("staff") },
  { code: "inventory.view", actor: toHolderActor("owner") },
  { code: "inventory.manage", actor: toHolderActor("owner") },
];

const TEXTS: readonly { name: string; text: TJson }[] = [
  { name: "255 characters", text: "t".repeat(255) },
  { name: "256 characters", text: "t".repeat(256) },
  { name: "255 emoji", text: "\u{1f600}".repeat(255) },
  { name: "only spaces", text: "  \u3000 " },
  { name: "spaces around it", text: "  Coliform  " },
  { name: "a number", text: 5 },
];

const BAD_PAIRS: readonly TJsonObject[] = [
  { type: "", date: "x" },
  { date: "x", result: "" },
  { result: "", fileId: "x" },
  { fileId: "x", nextDue: "x" },
  { fileId: toFileId(99), nextDue: "x" },
];

const CREATE_CASES = [
  toChangedCase("a test that is not due yet", {}),
  toChangedCase("next due yesterday", { nextDue: "2026-06-14" }),
  toChangedCase("next due today", { nextDue: "2026-06-15" }),
  toChangedCase("next due after exactly the reminder days", { nextDue: "2026-06-22" }),
  toChangedCase("next due one day after the reminder days", { nextDue: "2026-06-23" }),
  toChangedCase("no reminder days and next due today", { nextDue: "2026-06-15" }, { setup: [] }),
  toChangedCase("no reminder days and next due tomorrow", { nextDue: "2026-06-16" }, { setup: [] }),
  toChangedCase("zero reminder days and next due tomorrow", { nextDue: "2026-06-16" }, { setup: [toReminderStatement(0)] }),
  toChangedCase("reminder days that start exactly now", { nextDue: "2026-06-25" }, { setup: [toReminderStatement(1), toReminderStatement(30, NOW)] }),
  toChangedCase(
    "reminder days that start 1 ms after now",
    { nextDue: "2026-06-25" },
    { setup: [toReminderStatement(1), toReminderStatement(30, "2026-06-15T04:00:00.001Z")] }
  ),
  toChangedCase("a test dated today", { date: "2026-06-15" }),
  toChangedCase("a test dated tomorrow", { date: "2026-06-16" }),
  toChangedCase("the next day just before Manila midnight", { date: "2026-06-16" }, { now: BEFORE_MIDNIGHT }),
  toChangedCase("the next day at Manila midnight", { date: "2026-06-16" }, { now: MIDNIGHT }),
  toExistingCase("an older test of the type exists", { n: 1, date: "2026-06-09" }),
  toExistingCase("a newer test of the type exists", { n: 1, date: "2026-06-11" }),
  toExistingCase("a test of the same day was created earlier", { n: 1, date: "2026-06-10" }),
  toExistingCase("a test of the same day was created later", { n: 1, date: "2026-06-10", createdAt: "2026-06-15T05:00:00.000Z" }),
  toExistingCase("a newer test differs only in case", { n: 1, type: "bacteria", date: "2026-06-12" }),
  ...TEXTS.flatMap(({ name, text }) => [toChangedCase(`a type of ${name}`, { type: text }), toChangedCase(`a result of ${name}`, { result: text })]),
  toChangedCase("a leap day", { date: "2024-02-29", nextDue: "2028-02-29" }),
  toChangedCase("a date that does not exist", { date: "2026-02-29" }),
  toChangedCase("a next due that does not exist", { nextDue: "2026-02-29" }),
  toChangedCase("a date in year zero", { date: "0000-01-01" }),
  toChangedCase("a PDF file", { fileId: toFileId(2) }),
  toChangedCase("a file of another employee", { fileId: toFileId(3) }),
  toExistingCase("a file that another test already has", { n: 1, type: "Minerals" }),
  toChangedCase("an unknown file", { fileId: toFileId(99) }),
  toChangedCase("a file id in capitals", { fileId: toFileId(1).toUpperCase() }),
  ...BAD_PAIRS.map((changes) => toChangedCase(`a bad ${Object.keys(changes).join(" and ")}: ${Object.values(changes).join(" ")}`, changes)),
  toCreateCase("a list as the body", []),
  toCreateCase("a text as the body", "test"),
  toCreateCase("a null body", null),
  ...HOLDERS.map(({ code, actor }) => toChangedCase(`an employee with only ${code}`, {}, { setup: [...toHolderStatements([code]), REMINDER], actor })),
];

const HISTORY = [
  REMINDER,
  `update public.employees set active = false where id = '${WASHER_ID}'`,
  toLabTestStatement({ n: 1, date: "2026-06-01", nextDue: "2026-06-10", createdAt: "2026-06-12T00:00:00.000Z" }),
  toLabTestStatement({ n: 2, date: "2026-06-10", nextDue: "2026-06-20", createdAt: "2026-06-02T00:00:00.000Z", createdBy: WASHER_ID }),
  toLabTestStatement({ n: 3, date: "2026-06-20", nextDue: "2026-07-20" }),
  toLabTestStatement({ n: 4, type: "Minerals", date: "2026-05-01", nextDue: "2026-06-01" }),
  toLabTestStatement({ n: 5, type: "bacteria", date: "2026-04-01", nextDue: "2026-08-01" }),
];

const CROSSED = [toLabTestStatement({ n: 1, createdAt: "2026-06-03T00:00:00.000Z" }), toLabTestStatement({ n: 2, createdAt: "2026-06-02T00:00:00.000Z" })];

const TIED = [5, 2, 4, 1, 3].map((n) => toLabTestStatement({ n }));

const DUE_TODAY = [toLabTestStatement({ n: 1, nextDue: "2026-06-15" })];

const toListCase = (name: string, query: TJson, { setup = HISTORY, ...options }: TCaseOptions = {}) => toCase(name, { query }, { setup, ...options });

const LIST_CASES = [
  ...toPageQueryCases({ numberSearch: 5 }).map((written) => ({ ...written, setup: [...CLEAR, ...FILES, ...HISTORY], now: NOW })),
  toListCase("every test, latest date first", {}),
  toListCase("no tests", {}, { setup: [] }),
  toListCase("q does not filter", { q: "nothing matches this" }),
  toListCase("an older test stays without a status when the latest is on another page", { page: 3, pageSize: 1 }),
  toListCase("statuses without reminder days", {}, { setup: HISTORY.slice(1) }),
  toListCase("due today just before Manila midnight", {}, { setup: DUE_TODAY, now: BEFORE_MIDNIGHT }),
  toListCase("due today at Manila midnight", {}, { setup: DUE_TODAY, now: MIDNIGHT }),
  toListCase("the latest of two tests of one day is the one created later", {}, { setup: CROSSED }),
  ...[1, 2, 3].map((page) => toListCase(`page ${page} of tests created at one instant`, { page, pageSize: 2 }, { setup: TIED })),
  ...HOLDERS.map(({ code, actor }) => toCase(`an employee with only ${code}`, { query: {} }, { setup: [...toHolderStatements([code]), ...HISTORY], actor })),
];

const toCall = (fn: string, args: TJsonObject, now = NOW): TRaceCall => ({ fn, args, now, ...AS_OWNER });

const toCreateCall = (changes: TJsonObject = {}, now = NOW) => toCall("create_lab_test", { body: { ...BODY, ...changes } }, now);

const RECEIPT_SETUP = [...CLEAR, REMINDER, toFileRowStatement({ id: toReceiptFileId(1) }), ...toReceiptStatements(1, {})];

const SHARED_FILE_CALL = toCreateCall({ fileId: toReceiptFileId(1) });
const DELETE_RECEIPT_CALL = toCall("delete_receipt", { id: toReceiptId(1) });

export const labTestCases: TCasesByFunction = {
  list_lab_tests: {
    ...rpcContract.list_lab_tests,
    cases: LIST_CASES,
    races: [],
  },
  create_lab_test: {
    ...rpcContract.create_lab_test,
    cases: CREATE_CASES,
    races: [
      { name: "a test is saved, then the receipt with its file is deleted", setup: RECEIPT_SETUP, first: SHARED_FILE_CALL, second: DELETE_RECEIPT_CALL },
      { name: "a receipt is deleted, then a test is saved with its file", setup: RECEIPT_SETUP, first: DELETE_RECEIPT_CALL, second: SHARED_FILE_CALL },
      {
        name: "two tests of one type",
        setup: [...CLEAR, ...FILES, REMINDER],
        first: toCreateCall(),
        second: toCreateCall({ result: "Failed" }, "2026-06-15T04:00:00.001Z"),
      },
    ],
  },
};
