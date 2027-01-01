import { rpcContract } from "@wrs/contract/rpc/index";
import { OWNER_ID } from "../constants/employees.ts";
import type { TCasesByFunction, TJson, TJsonObject, TRace, TWrittenCase } from "../types.ts";
import { AS_OWNER } from "./support/asOwner.ts";
import { ATTACHMENT_ID, RECORD_ID } from "./support/attachmentIds.ts";
import { CASHIER_ID } from "./support/employeeIds.ts";
import { SETUP_TIME } from "./support/setupTime.ts";
import { STAFF_ACTORS } from "./support/staffActors.ts";
import { toAttachmentCreateCall } from "./support/toAttachmentCreateCall.ts";
import { toAttachmentRowStatement } from "./support/toAttachmentRowStatement.ts";
import { toBusinessId } from "./support/toBusinessId.ts";
import { toBusinessStatement } from "./support/toBusinessStatement.ts";
import { toCategoryId } from "./support/toCategoryId.ts";
import { toCategoryStatement } from "./support/toCategoryStatement.ts";
import { toFileRowStatement } from "./support/toFileRowStatement.ts";
import { toOverrideStatements } from "./support/toOverrideStatements.ts";
import { toPageQueryCases } from "./support/toPageQueryCases.ts";
import { toRaceCall } from "./support/toRaceCall.ts";
import { toReceiptFileId } from "./support/toReceiptFileId.ts";
import { toReceiptId } from "./support/toReceiptId.ts";
import { toReceiptStatements, type TReceiptRowOptions } from "./support/toReceiptStatements.ts";
import { toRecordStatements } from "./support/toRecordStatements.ts";
import { toSearchCases } from "./support/toSearchCases.ts";
import { toTagId } from "./support/toTagId.ts";
import { toTagStatement } from "./support/toTagStatement.ts";

type TCaseOptions = { setup?: readonly string[]; now?: string };

const UNKNOWN_NUMBER = 99;

const RECEIPT_ID = toReceiptId(1);
const PHOTO_ID = toReceiptFileId(50);
const SECOND_PHOTO_ID = toReceiptFileId(51);

const MAX_MONEY = 2147483647;

const BEFORE_MANILA_MIDNIGHT = "2026-06-30T15:59:59.999Z";
const MANILA_MIDNIGHT = "2026-06-30T16:00:00.000Z";

const toSavedReceiptStatements = (n: number, options: TReceiptRowOptions = {}) => [
  toFileRowStatement({ id: toReceiptFileId(n) }),
  ...toReceiptStatements(n, options),
];

const OPTIONS = [
  toBusinessStatement(1, "Depot"),
  toBusinessStatement(2, "Yard"),
  toBusinessStatement(3, "Empty shop"),
  toCategoryStatement(1, "Travel"),
  toCategoryStatement(2, "Bus", 1),
  toCategoryStatement(3, "Taxi", 1),
  toCategoryStatement(4, "Gifts"),
  toTagStatement(1, "Urgent"),
  toTagStatement(2, "Shared"),
  toTagStatement(3, "Unused"),
];

const toPhotoSetup = ({ mime, uploadedBy }: { mime?: string; uploadedBy?: string } = {}) => [
  ...OPTIONS,
  toFileRowStatement({ id: PHOTO_ID, mime, uploadedBy }),
];

const CREATE_SETUP = toPhotoSetup();
const PDF_SETUP = toPhotoSetup({ mime: "application/pdf" });
const USED_PHOTO_SETUP = [...OPTIONS, ...toSavedReceiptStatements(50)];

const MANY_TAG_NUMBERS = Array.from({ length: 21 }, (_, index) => index + 10);
const MANY_TAG_IDS = MANY_TAG_NUMBERS.map(toTagId);
const MANY_TAG_SETUP = [...CREATE_SETUP, ...MANY_TAG_NUMBERS.map((n) => toTagStatement(n, `Tag ${n}`))];

const REQUIRED_BODY = { fileId: PHOTO_ID, merchant: "Corner Store", date: "2026-01-02", total: 100 };

const FULL_BODY = {
  ...REQUIRED_BODY,
  businessId: toBusinessId(1),
  categoryId: toCategoryId(2),
  tax: 12,
  note: "fuel for the van",
  tagIds: [toTagId(1), toTagId(2)],
};

const toCreateCase = (name: string, body: TJson, { setup = CREATE_SETUP, now }: TCaseOptions = {}) => ({
  name,
  args: { body },
  setup,
  now,
  ...AS_OWNER,
});

const toChangedCreateCase = (name: string, changes: TJsonObject, options?: TCaseOptions) => toCreateCase(name, { ...REQUIRED_BODY, ...changes }, options);

const CREATE_CASES = [
  toCreateCase("all fields", FULL_BODY),
  toCreateCase("only the required fields", REQUIRED_BODY),
  toChangedCreateCase("null for every optional field", { businessId: null, categoryId: null, tax: null, note: null, tagIds: null }),
  toChangedCreateCase("an empty list of tags", { tagIds: [] }),
  toChangedCreateCase("a note of only spaces", { note: "   " }),
  toChangedCreateCase("spaces around the merchant and the note are removed", { merchant: "  Corner Store  ", note: "  fuel  " }),
  toChangedCreateCase("a merchant of 255 emoji", { merchant: "😀".repeat(255) }),
  toChangedCreateCase("a merchant of 256 emoji", { merchant: "😀".repeat(256) }),
  toChangedCreateCase("a merchant of only spaces", { merchant: "   " }),
  toChangedCreateCase("a note of 1000 emoji", { note: "😀".repeat(1000) }),
  toChangedCreateCase("a note of 1001 emoji", { note: "😀".repeat(1001) }),
  toChangedCreateCase("total 0", { total: 0 }),
  toChangedCreateCase("total 1", { total: 1 }),
  toChangedCreateCase("the largest total", { total: MAX_MONEY }),
  toChangedCreateCase("a total above the largest number", { total: MAX_MONEY + 1 }),
  toChangedCreateCase("tax below 0", { tax: -1 }),
  toChangedCreateCase("tax 0", { tax: 0 }),
  toChangedCreateCase("tax equal to the total", { tax: REQUIRED_BODY.total }),
  toChangedCreateCase("tax above the total", { tax: REQUIRED_BODY.total + 1 }),
  toChangedCreateCase("the day before the year 2000", { date: "1999-12-31" }),
  toChangedCreateCase("the first day of the year 2000", { date: "2000-01-01" }),
  toChangedCreateCase("today just before midnight in Manila", { date: "2026-06-30" }, { now: BEFORE_MANILA_MIDNIGHT }),
  toChangedCreateCase("tomorrow just before midnight in Manila", { date: "2026-07-01" }, { now: BEFORE_MANILA_MIDNIGHT }),
  toChangedCreateCase("today at midnight in Manila", { date: "2026-07-01" }, { now: MANILA_MIDNIGHT }),
  toChangedCreateCase("tomorrow at midnight in Manila", { date: "2026-07-02" }, { now: MANILA_MIDNIGHT }),
  toChangedCreateCase("a day that does not exist", { date: "2024-02-30" }),
  toChangedCreateCase("a date with a time", { date: "2026-01-02T00:00:00Z" }),
  toChangedCreateCase("20 tags", { tagIds: MANY_TAG_IDS.slice(0, 20) }, { setup: MANY_TAG_SETUP }),
  toChangedCreateCase("21 tags", { tagIds: MANY_TAG_IDS }, { setup: MANY_TAG_SETUP }),
  toChangedCreateCase("21 copies of one tag", { tagIds: Array.from({ length: 21 }, () => toTagId(1)) }),
  toChangedCreateCase("the same tag twice", { tagIds: [toTagId(1), toTagId(1)] }),
  toChangedCreateCase("the same tag in lower and upper case", { tagIds: [toTagId(1), toTagId(1).toUpperCase()] }),
  toChangedCreateCase("two tags sent in reverse order", { tagIds: [toTagId(2), toTagId(1)] }),
  toChangedCreateCase("one unknown tag among known tags", { tagIds: [toTagId(1), toTagId(UNKNOWN_NUMBER), toTagId(2)] }),
  toCreateCase("ids in capitals for the photo, business and category", {
    ...REQUIRED_BODY,
    fileId: PHOTO_ID.toUpperCase(),
    businessId: toBusinessId(1).toUpperCase(),
    categoryId: toCategoryId(2).toUpperCase(),
  }),
  toChangedCreateCase("a main category", { categoryId: toCategoryId(1) }),
  toChangedCreateCase("a subcategory", { categoryId: toCategoryId(3) }),
  toCreateCase("a PNG photo", REQUIRED_BODY, { setup: toPhotoSetup({ mime: "image/png" }) }),
  toCreateCase("a JPEG photo", REQUIRED_BODY, { setup: toPhotoSetup({ mime: "image/jpeg" }) }),
  toCreateCase("a WebP photo", REQUIRED_BODY, { setup: toPhotoSetup({ mime: "image/webp" }) }),
  toCreateCase("a PDF as the photo", REQUIRED_BODY, { setup: PDF_SETUP }),
  toCreateCase("a HEIC photo", REQUIRED_BODY, { setup: toPhotoSetup({ mime: "image/heic" }) }),
  toChangedCreateCase("an unknown photo", { fileId: toReceiptFileId(UNKNOWN_NUMBER) }),
  toCreateCase("a photo that another receipt uses", REQUIRED_BODY, { setup: USED_PHOTO_SETUP }),
  toCreateCase("a photo that another employee uploaded", REQUIRED_BODY, { setup: toPhotoSetup({ uploadedBy: CASHIER_ID }) }),
  toChangedCreateCase("an unknown photo and a bad merchant", { fileId: toReceiptFileId(UNKNOWN_NUMBER), merchant: 5 }),
  toChangedCreateCase("an unknown photo and a business that is not an id", { fileId: toReceiptFileId(UNKNOWN_NUMBER), businessId: "x" }),
  toChangedCreateCase("an unknown business and an unknown category", {
    businessId: toBusinessId(UNKNOWN_NUMBER),
    categoryId: toCategoryId(UNKNOWN_NUMBER),
  }),
  toChangedCreateCase("an unknown business and a category that is not an id", { businessId: toBusinessId(UNKNOWN_NUMBER), categoryId: "x" }),
  toChangedCreateCase("a PDF and an unknown business", { businessId: toBusinessId(UNKNOWN_NUMBER) }, { setup: PDF_SETUP }),
  toChangedCreateCase("an unknown business and a bad date", { businessId: toBusinessId(UNKNOWN_NUMBER), date: "x" }),
  toChangedCreateCase("an unknown category and a bad merchant", { categoryId: toCategoryId(UNKNOWN_NUMBER), merchant: 5 }),
  toChangedCreateCase("a bad merchant and an unknown tag", { merchant: 5, tagIds: [toTagId(UNKNOWN_NUMBER)] }),
  toChangedCreateCase("a future date and an unknown tag", { date: "2026-07-02", tagIds: [toTagId(UNKNOWN_NUMBER)] }, { now: MANILA_MIDNIGHT }),
  toChangedCreateCase("an unknown tag and tax above the total", { tagIds: [toTagId(UNKNOWN_NUMBER)], tax: 101 }),
  toChangedCreateCase("a used photo and tax above the total", { tax: 101 }, { setup: USED_PHOTO_SETUP }),
  toCreateCase("a null body", null),
  toCreateCase("a body that is a text", "Corner Store"),
  toCreateCase("a body that is a list", [REQUIRED_BODY]),
];

const SAVED_RECEIPT = toSavedReceiptStatements(1, {
  business: 1,
  category: 2,
  tags: [1, 2],
  merchant: "Corner Store",
  note: "fuel for the van",
  total: 100,
  tax: 10,
});

const SAVED_SETUP = [...OPTIONS, ...SAVED_RECEIPT];

const UPDATE_SETUP = [...SAVED_SETUP, toFileRowStatement({ id: PHOTO_ID })];

const toUpdateCase = (name: string, body: TJson, { id = RECEIPT_ID, now }: { id?: string | null; now?: string } = {}) => ({
  name,
  args: { id, body },
  setup: UPDATE_SETUP,
  now,
  ...AS_OWNER,
});

const UPDATE_CASES = [
  toUpdateCase("only the business", { businessId: toBusinessId(2) }),
  toUpdateCase("only the category", { categoryId: toCategoryId(4) }),
  toUpdateCase("only the merchant", { merchant: "Hardware" }),
  toUpdateCase("only the date", { date: "2025-12-31" }),
  toUpdateCase("only the total", { total: 200 }),
  toUpdateCase("only the tax", { tax: 20 }),
  toUpdateCase("only the note", { note: "nails" }),
  toUpdateCase("only the tags", { tagIds: [toTagId(3)] }),
  toUpdateCase("a null business clears it", { businessId: null }),
  toUpdateCase("a null category clears it", { categoryId: null }),
  toUpdateCase("a null note clears it", { note: null }),
  toUpdateCase("a note of only spaces clears it", { note: "   " }),
  toUpdateCase("null tags clear them", { tagIds: null }),
  toUpdateCase("a null tax makes it 0", { tax: null }),
  toUpdateCase("a null merchant is refused", { merchant: null }),
  toUpdateCase("a null date is refused", { date: null }),
  toUpdateCase("a null total is refused", { total: null }),
  toUpdateCase("nothing to change", {}),
  toUpdateCase("the same values again", {
    businessId: toBusinessId(1),
    categoryId: toCategoryId(2),
    merchant: "Corner Store",
    date: "2026-01-02",
    total: 100,
    tax: 10,
    note: "fuel for the van",
    tagIds: [toTagId(1), toTagId(2)],
  }),
  toUpdateCase("an empty list of tags", { tagIds: [] }),
  toUpdateCase("tags replaced by a list that keeps one", { tagIds: [toTagId(3), toTagId(2)] }),
  toUpdateCase("a sent photo is ignored", { fileId: PHOTO_ID, merchant: "Hardware" }),
  toUpdateCase("a total below the stored tax", { total: 5 }),
  toUpdateCase("a total equal to the stored tax", { total: 10 }),
  toUpdateCase("a tax above the stored total", { tax: 200 }),
  toUpdateCase("total and tax changed together", { total: 500, tax: 300 }),
  toUpdateCase("a total lowered with a null tax", { total: 5, tax: null }),
  toUpdateCase("today at midnight in Manila", { date: "2026-07-01" }, { now: MANILA_MIDNIGHT }),
  toUpdateCase("tomorrow at midnight in Manila", { date: "2026-07-02" }, { now: MANILA_MIDNIGHT }),
  toUpdateCase("an unknown id", { merchant: "Hardware" }, { id: toReceiptId(UNKNOWN_NUMBER) }),
  toUpdateCase("a null id", { merchant: "Hardware" }, { id: null }),
  toUpdateCase("unknown id and bad body", { merchant: 5 }, { id: toReceiptId(UNKNOWN_NUMBER) }),
  toUpdateCase("an unknown business", { businessId: toBusinessId(UNKNOWN_NUMBER) }),
  toUpdateCase("an unknown category", { categoryId: toCategoryId(UNKNOWN_NUMBER) }),
  toUpdateCase("an unknown tag", { tagIds: [toTagId(1), toTagId(UNKNOWN_NUMBER)] }),
  toUpdateCase("an unknown business and an unknown category", {
    businessId: toBusinessId(UNKNOWN_NUMBER),
    categoryId: toCategoryId(UNKNOWN_NUMBER),
  }),
  toUpdateCase("an unknown business and a category that is not an id", { businessId: toBusinessId(UNKNOWN_NUMBER), categoryId: "x" }),
  toUpdateCase("an unknown business and a bad date", { businessId: toBusinessId(UNKNOWN_NUMBER), date: "x" }),
  toUpdateCase("an unknown category and a bad merchant", { categoryId: toCategoryId(UNKNOWN_NUMBER), merchant: 5 }),
  toUpdateCase("a bad merchant and an unknown tag", { merchant: 5, tagIds: [toTagId(UNKNOWN_NUMBER)] }),
  toUpdateCase("a future date and an unknown tag", { date: "2026-07-02", tagIds: [toTagId(UNKNOWN_NUMBER)] }, { now: MANILA_MIDNIGHT }),
  toUpdateCase("an unknown tag and tax above the total", { tagIds: [toTagId(UNKNOWN_NUMBER)], tax: 101 }),
];

const toIdCase = (name: string, id: string | null, setup: readonly string[]) => ({ name, args: { id }, setup, ...AS_OWNER });

const toAttachedPhotoSetup = (removed: { deletedAt?: string; deletedBy?: string } = {}) => [
  ...SAVED_SETUP,
  ...toRecordStatements({ recordType: "supplier", id: RECORD_ID }),
  toAttachmentRowStatement({
    id: ATTACHMENT_ID,
    recordType: "supplier",
    recordId: RECORD_ID,
    fileId: toReceiptFileId(1),
    createdBy: OWNER_ID,
    ...removed,
  }),
];

const EXPENSE_PHOTO_SETUP = [
  ...SAVED_SETUP,
  ...toRecordStatements({ recordType: "expense", id: RECORD_ID }),
  `update public.expenses set receipt_file_id = '${toReceiptFileId(1)}' where id = '${RECORD_ID}'`,
];

const LOAN_PHOTO_SETUP = [
  ...SAVED_SETUP,
  ...toRecordStatements({ recordType: "loan", id: RECORD_ID }),
  `update public.loans set authorization_file_id = '${toReceiptFileId(1)}' where id = '${RECORD_ID}'`,
];

const LAB_TEST_PHOTO_SETUP = [
  ...SAVED_SETUP,
  `insert into public.lab_tests (id, created_at, updated_at, type, date, result, next_due, created_by, file_id)
    values ('${RECORD_ID}', '${SETUP_TIME}', '${SETUP_TIME}', 'Water', '2026-01-02', 'Passed', '2026-02-02', '${OWNER_ID}', '${toReceiptFileId(1)}')`,
];

const DELETE_CASES = [
  toIdCase("a receipt with tags and a category", RECEIPT_ID, SAVED_SETUP),
  toIdCase("a photo that is also attached to another record", RECEIPT_ID, toAttachedPhotoSetup()),
  toIdCase("a photo of a removed attachment", RECEIPT_ID, toAttachedPhotoSetup({ deletedAt: SETUP_TIME, deletedBy: OWNER_ID })),
  toIdCase("a photo that an expense uses", RECEIPT_ID, EXPENSE_PHOTO_SETUP),
  toIdCase("a photo that a loan uses", RECEIPT_ID, LOAN_PHOTO_SETUP),
  toIdCase("a photo that a lab test uses", RECEIPT_ID, LAB_TEST_PHOTO_SETUP),
  toIdCase("an unknown id", toReceiptId(UNKNOWN_NUMBER), SAVED_SETUP),
  toIdCase("a null id", null, SAVED_SETUP),
];

const toSortedNameSetup = (names: readonly string[]) => {
  const numbers = names.map((_, index) => index + 11);

  return [...names.map((name, index) => toTagStatement(index + 11, name)), ...toSavedReceiptStatements(1, { tags: numbers })];
};

const FULL_RECEIPT_SETUP = [
  ...OPTIONS,
  ...toSavedReceiptStatements(1, {
    business: 1,
    category: 2,
    tags: [1, 2],
    merchant: "Corner Store",
    note: "fuel for the van",
    total: 100,
    tax: 12,
    createdAt: "2026-01-03T08:30:00.123Z",
    createdBy: CASHIER_ID,
  }),
];

const GET_CASES = [
  toIdCase("all fields, made by another employee", RECEIPT_ID, FULL_RECEIPT_SETUP),
  toIdCase("no optional fields", RECEIPT_ID, toSavedReceiptStatements(1)),
  toIdCase("a main category", RECEIPT_ID, [...OPTIONS, ...toSavedReceiptStatements(1, { category: 1 })]),
  toIdCase("a subcategory", RECEIPT_ID, [...OPTIONS, ...toSavedReceiptStatements(1, { category: 3 })]),
  toIdCase("tags with capitals and accents", RECEIPT_ID, toSortedNameSetup(["Zed", "apple", "Éclair", "eclair", "Banana"])),
  toIdCase("an unknown id", toReceiptId(UNKNOWN_NUMBER), FULL_RECEIPT_SETUP),
  toIdCase("a null id", null, FULL_RECEIPT_SETUP),
];

const RISING_DATES_FALLING_TIMES_SETUP = [
  ...OPTIONS,
  ...toSavedReceiptStatements(1, {
    business: 1,
    category: 1,
    tags: [1, 2],
    merchant: "Corner Store",
    note: "fuel for the van",
    date: "2026-01-02",
    total: 100,
    tax: 1,
    createdAt: "2026-01-10T05:00:00Z",
  }),
  ...toSavedReceiptStatements(2, {
    business: 1,
    category: 2,
    tags: [1],
    merchant: "Night Market",
    note: "rice",
    date: "2026-01-03",
    total: 200,
    tax: 3,
    createdAt: "2026-01-10T04:00:00Z",
  }),
  ...toSavedReceiptStatements(3, {
    category: 3,
    tags: [2],
    merchant: "Shop 365",
    date: "2026-01-04",
    total: 400,
    tax: 5,
    createdAt: "2026-01-10T03:00:00Z",
  }),
  ...toSavedReceiptStatements(4, {
    business: 2,
    category: 4,
    merchant: "Hardware",
    date: "2026-01-05",
    total: 800,
    tax: 7,
    createdAt: "2026-01-10T02:00:00Z",
  }),
  ...toSavedReceiptStatements(5, {
    merchant: "Alley Kiosk",
    note: "ice",
    date: "2026-01-06",
    total: 1600,
    tax: 11,
    createdAt: "2026-01-10T01:00:00Z",
  }),
];

const SEARCH_SETUP = ["Niño Bakery", "Nino Hardware", "100% Juice", "Snack_Bar", "Back\\Door", "Plain"].flatMap((merchant, index) =>
  toSavedReceiptStatements(index + 1, { merchant, total: index + 1 })
);

const MATCHING_RECEIPT = { business: 1, category: 2, tags: [1], merchant: "Corner Store", date: "2026-01-03" };

const ONE_MATCH_AND_ONE_MISS_PER_FILTER_SETUP = [
  ...OPTIONS,
  ...[{}, { merchant: "Night Market" }, { business: 2 }, { category: 4 }, { tags: [2] }, { date: "2026-01-01" }, { date: "2026-01-05" }].flatMap(
    (miss, index) => toSavedReceiptStatements(index + 1, { ...MATCHING_RECEIPT, ...miss, total: 2 ** index, tax: index })
  ),
];

const ALL_FILTERS = {
  q: "corner",
  scope: "business",
  businessId: toBusinessId(1),
  categoryId: toCategoryId(1),
  tagId: toTagId(1),
  from: "2026-01-02",
  to: "2026-01-04",
};

const LARGEST_TOTALS_SETUP = [1, 2].flatMap((n) => toSavedReceiptStatements(n, { total: MAX_MONEY, tax: MAX_MONEY }));

const SAME_DATE_TIMES_OUT_OF_ID_ORDER_SETUP = [
  ...toSavedReceiptStatements(1, { createdAt: "2026-01-10T03:00:00Z", total: 1 }),
  ...toSavedReceiptStatements(2, { createdAt: "2026-01-10T01:00:00Z", total: 2 }),
  ...toSavedReceiptStatements(3, { createdAt: "2026-01-10T02:00:00Z", total: 3 }),
];

const SAME_TIME_SETUP = [2, 3, 1].flatMap((n) => toSavedReceiptStatements(n, { total: n }));

const toQueryCase = (name: string, query: TJsonObject, setup: readonly string[] = RISING_DATES_FALLING_TIMES_SETUP) => ({
  name,
  args: { query },
  setup,
  ...AS_OWNER,
});

const FILTER_QUERIES: readonly (readonly [string, TJsonObject])[] = [
  ["every scope", { scope: "all" }],
  ["personal receipts", { scope: "personal" }],
  ["business receipts", { scope: "business" }],
  ["one business", { businessId: toBusinessId(1) }],
  ["a business with the personal scope", { scope: "personal", businessId: toBusinessId(1) }],
  ["a business with the business scope", { scope: "business", businessId: toBusinessId(2) }],
  ["a main category counts its subcategories", { categoryId: toCategoryId(1) }],
  ["a subcategory leaves out its parent and sibling", { categoryId: toCategoryId(2) }],
  ["one tag", { tagId: toTagId(2) }],
  ["a tag without receipts", { tagId: toTagId(3) }],
  ["an unknown business", { businessId: toBusinessId(UNKNOWN_NUMBER) }],
  ["an unknown category", { categoryId: toCategoryId(UNKNOWN_NUMBER) }],
  ["an unknown tag", { tagId: toTagId(UNKNOWN_NUMBER) }],
  ["from the date of a receipt", { from: "2026-01-03" }],
  ["to the date of a receipt", { to: "2026-01-05" }],
  ["from and to include both days", { from: "2026-01-03", to: "2026-01-05" }],
  ["from equal to to", { from: "2026-01-04", to: "2026-01-04" }],
  ["from after to", { from: "2026-01-05", to: "2026-01-03" }],
  ["empty filters are left out", { from: "", to: "", scope: "", businessId: "", categoryId: "", tagId: "" }],
];

const BAD_FILTER_QUERIES: readonly (readonly [string, TJsonObject])[] = [
  ["a bad from is named before a bad to", { from: "2024-02-30", to: "x" }],
  ["a bad to is named before a long search", { to: "2026-01-02T00:00:00Z", q: "a".repeat(101) }],
  ["a long search is named before a bad scope", { q: "a".repeat(101), scope: "x" }],
  ["a bad scope is named before a bad business", { scope: "x", businessId: "x" }],
  ["a bad business is named before a bad category", { businessId: "x", categoryId: "x" }],
  ["a bad category is named before a bad tag", { categoryId: "x", tagId: "x" }],
  ["a bad tag is named before from after to", { tagId: "x", from: "2026-01-05", to: "2026-01-03" }],
];

const LIST_CASES: TWrittenCase[] = [
  ...toPageQueryCases({ numberSearch: 365 }).map((pageCase) => ({ ...pageCase, setup: RISING_DATES_FALLING_TIMES_SETUP })),
  ...toSearchCases({ setup: SEARCH_SETUP }),
  ...FILTER_QUERIES.map(([name, query]) => toQueryCase(name, query)),
  ...BAD_FILTER_QUERIES.map(([name, query]) => toQueryCase(name, query)),
  toQueryCase("a bad page is named before a bad filter", { page: 0, from: "x" }),
  toQueryCase("all filters together", ALL_FILTERS, ONE_MATCH_AND_ONE_MISS_PER_FILTER_SETUP),
  toQueryCase("search across the merchant and the note", { q: "store fuel" }),
  toQueryCase("search across the note and the business", { q: "van depot" }),
  toQueryCase("search of a receipt with no note and no business", { q: "shop 365" }),
  toQueryCase("search across an empty note needs two spaces", { q: "hardware  yard" }),
  toQueryCase("search across an empty note with one space finds nothing", { q: "hardware yard" }),
  toQueryCase("search does not read the category name", { q: "Gifts" }),
  toQueryCase("first page of two", { pageSize: 2 }),
  toQueryCase("second page of two", { pageSize: 2, page: 2 }),
  toQueryCase("last page is not full", { pageSize: 2, page: 3 }),
  toQueryCase("a page past the end keeps the sums", { pageSize: 2, page: 99 }),
  toQueryCase("two of the largest totals", {}, LARGEST_TOTALS_SETUP),
  toQueryCase("one date is ordered by creation time", {}, SAME_DATE_TIMES_OUT_OF_ID_ORDER_SETUP),
  toQueryCase("one date and time is ordered by id", {}, SAME_TIME_SETUP),
];

const toReceiptSeriesStatements = (count: number) => [
  `insert into public.files (id, original_name, mime, size, uploaded_by, created_at, updated_at)
    select ('${toReceiptFileId(0).slice(0, -12)}' || lpad(n::text, 12, '0'))::uuid, 'counter.png', 'image/png', 10, '${OWNER_ID}', '${SETUP_TIME}', '${SETUP_TIME}'
    from generate_series(1, ${count}) n`,
  `insert into public.receipts (id, created_at, updated_at, file_id, business_id, category_id, merchant, receipt_date, total, tax, created_by)
    select ('${toReceiptId(0).slice(0, -12)}' || lpad(n::text, 12, '0'))::uuid, '${SETUP_TIME}'::timestamptz + n * interval '1 second', '${SETUP_TIME}',
      ('${toReceiptFileId(0).slice(0, -12)}' || lpad(n::text, 12, '0'))::uuid, '${toBusinessId(1)}'::uuid,
      case when n % 2 = 0 then '${toCategoryId(2)}'::uuid end, 'Shop ' || n, date '2025-01-01' + (n % 90), n, n % 7, '${OWNER_ID}'
    from generate_series(1, ${count}) n`,
];

const MOST_ROWS_SETUP = [...OPTIONS, ...toReceiptSeriesStatements(200)];

const TOO_MANY_ROWS_SETUP = [...MOST_ROWS_SETUP, ...toSavedReceiptStatements(201, { business: 2 })];

const toGroupSetup = (names: readonly string[]) =>
  names.flatMap((name, index) => [
    toBusinessStatement(index + 11, name),
    toCategoryStatement(index + 11, name),
    ...toSavedReceiptStatements(index + 1, { business: index + 11, category: index + 11 }),
  ]);

const BUILT_IN_NAMES_SETUP = [
  ...OPTIONS,
  toCategoryStatement(21, "Uncategorized"),
  toBusinessStatement(21, "Personal"),
  ...toSavedReceiptStatements(1, { business: 21, category: 21, total: 100 }),
  ...toSavedReceiptStatements(2, { total: 200 }),
  ...toSavedReceiptStatements(3, { business: 1, category: 4, total: 250 }),
];

const REPORT_CASES = [
  toQueryCase("no filters", {}),
  ...FILTER_QUERIES.map(([name, query]) => toQueryCase(name, query)),
  ...BAD_FILTER_QUERIES.map(([name, query]) => toQueryCase(name, query)),
  toQueryCase("all filters together", ALL_FILTERS, ONE_MATCH_AND_ONE_MISS_PER_FILTER_SETUP),
  toQueryCase("a search with spaces around it", { q: "  corner store  " }),
  toQueryCase("200 receipts", {}, MOST_ROWS_SETUP),
  toQueryCase("201 receipts are too many", {}, TOO_MANY_ROWS_SETUP),
  toQueryCase("201 receipts with 200 after the business filter", { businessId: toBusinessId(1) }, TOO_MANY_ROWS_SETUP),
  toQueryCase("equal totals are ordered by labels with capitals and accents", {}, toGroupSetup(["Zed", "apple", "Éclair", "eclair", "Banana"])),
  toQueryCase("names of the built-in groups join them", {}, BUILT_IN_NAMES_SETUP),
  toQueryCase("no receipts", {}, OPTIONS),
  toQueryCase("two of the largest totals", {}, LARGEST_TOTALS_SETUP),
  toQueryCase("one date is ordered by creation time", {}, SAME_DATE_TIMES_OUT_OF_ID_ORDER_SETUP),
  toQueryCase("one date and time is ordered by id", {}, SAME_TIME_SETUP),
];

const RACE_SETUP = [
  ...OPTIONS,
  ...toSavedReceiptStatements(1, { business: 1, category: 2, tags: [1], merchant: "Corner Store", total: 100, tax: 10 }),
  toFileRowStatement({ id: PHOTO_ID }),
  toFileRowStatement({ id: SECOND_PHOTO_ID }),
];

const ATTACH_RACE_SETUP = [...RACE_SETUP, ...toRecordStatements({ recordType: "supplier", id: RECORD_ID })];

const ATTACH_CALL = toAttachmentCreateCall({ recordType: "supplier", recordId: RECORD_ID, fileId: toReceiptFileId(1) });

const toCreateRaceCall = (changes: TJsonObject = {}) => toRaceCall("create_receipt", { body: { ...REQUIRED_BODY, ...changes } });

const toUpdateRaceCall = (body: TJsonObject) => toRaceCall("update_receipt", { id: RECEIPT_ID, body });

const toFullFormRaceCall = (changes: TJsonObject) =>
  toUpdateRaceCall({
    businessId: toBusinessId(1),
    categoryId: toCategoryId(2),
    merchant: "Corner Store",
    date: "2026-01-02",
    total: 100,
    tax: 10,
    note: null,
    tagIds: [toTagId(1)],
    ...changes,
  });

const DELETE_RECEIPT_CALL = toRaceCall("delete_receipt", { id: RECEIPT_ID });

const toBusinessDeleteCall = (n: number) => toRaceCall("delete_receipt_business", { id: toBusinessId(n) });

const toCategoryDeleteCall = (n: number) => toRaceCall("delete_receipt_category", { id: toCategoryId(n) });

const toTagDeleteCall = (n: number) => toRaceCall("delete_receipt_tag", { id: toTagId(n) });

const toRace = (name: string, first: TRace["first"], second: TRace["second"]): TRace => ({ name, setup: RACE_SETUP, first, second });

const CREATE_RACES = [
  toRace("a receipt is created with a business, then the business is deleted", toCreateRaceCall({ businessId: toBusinessId(3) }), toBusinessDeleteCall(3)),
  toRace("the business is deleted, then a receipt is created with it", toBusinessDeleteCall(3), toCreateRaceCall({ businessId: toBusinessId(3) })),
  toRace("a receipt is created with a category, then the category is deleted", toCreateRaceCall({ categoryId: toCategoryId(4) }), toCategoryDeleteCall(4)),
  toRace("the category is deleted, then a receipt is created with it", toCategoryDeleteCall(4), toCreateRaceCall({ categoryId: toCategoryId(4) })),
  toRace("a receipt is created with a subcategory, then the parent is deleted", toCreateRaceCall({ categoryId: toCategoryId(3) }), toCategoryDeleteCall(1)),
  toRace("the parent is deleted, then a receipt is created with its subcategory", toCategoryDeleteCall(1), toCreateRaceCall({ categoryId: toCategoryId(3) })),
  toRace(
    "a receipt is created with a main category, then its subcategory is deleted",
    toCreateRaceCall({ categoryId: toCategoryId(1) }),
    toCategoryDeleteCall(2)
  ),
  toRace("a receipt is created with a tag, then the tag is deleted", toCreateRaceCall({ tagIds: [toTagId(3)] }), toTagDeleteCall(3)),
  toRace("the tag is deleted, then a receipt is created with it", toTagDeleteCall(3), toCreateRaceCall({ tagIds: [toTagId(3)] })),
  toRace("the same receipt is saved twice", toCreateRaceCall(), toCreateRaceCall()),
  toRace("a receipt is deleted, then its photo is used again", DELETE_RECEIPT_CALL, toCreateRaceCall({ fileId: toReceiptFileId(1) })),
  toRace(
    "two receipts are created for one business",
    toCreateRaceCall({ businessId: toBusinessId(1) }),
    toCreateRaceCall({ fileId: SECOND_PHOTO_ID, businessId: toBusinessId(1) })
  ),
];

const UPDATE_RACES = [
  toRace("a receipt is moved to a business, then the business is deleted", toUpdateRaceCall({ businessId: toBusinessId(3) }), toBusinessDeleteCall(3)),
  toRace("the business is deleted, then a receipt is moved to it", toBusinessDeleteCall(3), toUpdateRaceCall({ businessId: toBusinessId(3) })),
  toRace("a receipt is moved away from a business, then the business is deleted", toUpdateRaceCall({ businessId: toBusinessId(2) }), toBusinessDeleteCall(1)),
  toRace("the merchant is changed, then the category is deleted", toUpdateRaceCall({ merchant: "Hardware" }), toCategoryDeleteCall(2)),
  toRace("a receipt is moved to a category, then the category is deleted", toUpdateRaceCall({ categoryId: toCategoryId(4) }), toCategoryDeleteCall(4)),
  toRace("the category is deleted, then a receipt is moved to it", toCategoryDeleteCall(4), toUpdateRaceCall({ categoryId: toCategoryId(4) })),
  toRace("a receipt is moved to another category, then the old one is deleted", toUpdateRaceCall({ categoryId: toCategoryId(4) }), toCategoryDeleteCall(2)),
  toRace("its category is deleted, then the merchant is changed", toCategoryDeleteCall(2), toUpdateRaceCall({ merchant: "Hardware" })),
  toRace("its category is deleted, then the full form sends it", toCategoryDeleteCall(2), toFullFormRaceCall({ merchant: "Hardware" })),
  toRace("the parent is deleted, then the full form sends the subcategory", toCategoryDeleteCall(1), toFullFormRaceCall({ merchant: "Hardware" })),
  toRace("a tag is added, then the tag is deleted", toUpdateRaceCall({ tagIds: [toTagId(3)] }), toTagDeleteCall(3)),
  toRace("the tag is deleted, then a receipt gets it", toTagDeleteCall(3), toUpdateRaceCall({ tagIds: [toTagId(3)] })),
  toRace("its tag is deleted, then the full form sends it", toTagDeleteCall(1), toFullFormRaceCall({ merchant: "Hardware" })),
  toRace("its tag is deleted, then the merchant is changed", toTagDeleteCall(1), toUpdateRaceCall({ merchant: "Hardware" })),
  toRace("a tag is removed, then the tag is deleted", toUpdateRaceCall({ tagIds: [] }), toTagDeleteCall(1)),
  toRace("the total is lowered, then the tax is raised above it", toUpdateRaceCall({ total: 50 }), toUpdateRaceCall({ tax: 80 })),
  toRace("the tax is raised, then the total is lowered below it", toUpdateRaceCall({ tax: 90 }), toUpdateRaceCall({ total: 80 })),
  toRace("the merchant is changed, then the note", toUpdateRaceCall({ merchant: "Hardware" }), toUpdateRaceCall({ note: "nails" })),
  toRace("the tags are changed twice", toUpdateRaceCall({ tagIds: [toTagId(2)] }), toUpdateRaceCall({ tagIds: [toTagId(3)] })),
  toRace("the receipt is deleted, then changed", DELETE_RECEIPT_CALL, toUpdateRaceCall({ merchant: "Hardware" })),
  toRace("the receipt is changed, then deleted", toUpdateRaceCall({ merchant: "Hardware" }), DELETE_RECEIPT_CALL),
];

const DELETE_RACES: TRace[] = [
  toRace("the receipt is deleted twice", DELETE_RECEIPT_CALL, DELETE_RECEIPT_CALL),
  { name: "the photo is attached, then the receipt is deleted", setup: ATTACH_RACE_SETUP, first: ATTACH_CALL, second: DELETE_RECEIPT_CALL },
  { name: "the receipt is deleted, then its photo is attached", setup: ATTACH_RACE_SETUP, first: DELETE_RECEIPT_CALL, second: ATTACH_CALL },
];

const toScanCase = (name: string, body: TJson, { setup = CREATE_SETUP, actor = AS_OWNER }: { setup?: readonly string[]; actor?: typeof AS_OWNER } = {}) => ({
  name,
  args: { body },
  setup,
  ...actor,
});

const SCAN_BODY = { fileId: PHOTO_ID };

const SCAN_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf", "image/heic"];

const LETTERED_PHOTO_ID = "abcdefab-cdef-4abc-8def-abcdefabcdef";

const LETTERED_PHOTO_SETUP = [toFileRowStatement({ id: LETTERED_PHOTO_ID })];

const CASHIER_MAY_MANAGE = toOverrideStatements({ employeeId: CASHIER_ID, effect: "grant", codes: ["receipts.manage"] });

const OWNER_MAY_NOT_MANAGE = toOverrideStatements({ employeeId: OWNER_ID, effect: "remove", codes: ["receipts.manage"] });

const AS_CASHIER = { actorId: CASHIER_ID, workspace: "cashier" };

const SCAN_CASES = [
  toScanCase("a photo", SCAN_BODY),
  toScanCase("a null body", null),
  toScanCase("a body that is a list", [SCAN_BODY]),
  toScanCase("a body that is a text", PHOTO_ID),
  toScanCase("a body with more keys and no photo id", { mime: "image/png", extra: 1 }),
  toScanCase("no photo id", {}),
  toScanCase("a null photo id", { fileId: null }),
  toScanCase("a photo id that is a number", { fileId: 5 }),
  toScanCase("a photo id that is a list", { fileId: [PHOTO_ID] }),
  toScanCase("a photo id that is not an id", { fileId: "x" }),
  toScanCase("a photo id without hyphens", { fileId: PHOTO_ID.replaceAll("-", "") }),
  toScanCase("a photo id in braces", { fileId: `{${PHOTO_ID}}` }),
  toScanCase("a photo id with spaces around it", { fileId: ` ${PHOTO_ID} ` }),
  toScanCase("a photo id with a line break after it", { fileId: `${PHOTO_ID}\n` }),
  toScanCase("a photo id with an unknown version", { fileId: "00000000-0000-9000-8000-000000000001" }),
  toScanCase("a photo id with an unknown variant", { fileId: "00000000-0000-4000-c000-000000000001" }),
  toScanCase("the photo id of only zeros", { fileId: "00000000-0000-0000-0000-000000000000" }),
  toScanCase("the photo id of only f in capitals", { fileId: "FFFFFFFF-FFFF-FFFF-FFFF-FFFFFFFFFFFF" }),
  toScanCase("a photo id in capitals", { fileId: LETTERED_PHOTO_ID.toUpperCase() }, { setup: LETTERED_PHOTO_SETUP }),
  toScanCase("an unknown photo", { fileId: toReceiptFileId(UNKNOWN_NUMBER) }),
  ...SCAN_TYPES.map((mime) => toScanCase(`a file of type ${mime}`, SCAN_BODY, { setup: toPhotoSetup({ mime }) })),
  toScanCase("a photo that another employee uploaded", SCAN_BODY, { setup: toPhotoSetup({ uploadedBy: CASHIER_ID }) }),
  toScanCase("a photo that a receipt uses", SCAN_BODY, { setup: USED_PHOTO_SETUP }),
  ...STAFF_ACTORS.flatMap(({ role, actor }) => [
    toScanCase(`a ${role} may not scan`, SCAN_BODY, { actor }),
    toScanCase(`a ${role} with a bad body`, null, { actor }),
  ]),
  toScanCase("a cashier granted receipts.manage", SCAN_BODY, { setup: [...CREATE_SETUP, ...CASHIER_MAY_MANAGE], actor: AS_CASHIER }),
  toScanCase("the owner with receipts.manage taken away", SCAN_BODY, { setup: [...CREATE_SETUP, ...OWNER_MAY_NOT_MANAGE] }),
];

export const receiptCases: TCasesByFunction = {
  authorize_receipt_scan: { ...rpcContract.authorize_receipt_scan, cases: SCAN_CASES, races: [] },
  create_receipt: { ...rpcContract.create_receipt, cases: CREATE_CASES, races: CREATE_RACES },
  get_receipt: { ...rpcContract.get_receipt, cases: GET_CASES, races: [] },
  update_receipt: { ...rpcContract.update_receipt, cases: UPDATE_CASES, races: UPDATE_RACES },
  delete_receipt: { ...rpcContract.delete_receipt, cases: DELETE_CASES, races: DELETE_RACES },
  list_receipts: { ...rpcContract.list_receipts, cases: LIST_CASES, races: [] },
  get_receipt_report: { ...rpcContract.get_receipt_report, cases: REPORT_CASES, races: [] },
};
