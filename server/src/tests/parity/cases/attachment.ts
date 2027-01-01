import { attachmentRecordTypeSchema, type TAttachmentRecordType } from "@wrs/contract/attachment";
import { rpcContract } from "@wrs/contract/rpc/index";
import { OWNER_ID } from "../constants/employees.ts";
import type { TCasesByFunction, TJson } from "../types.ts";
import {
  ATTACHMENT_ID,
  FILE_ID,
  OTHER_RECORD_ID,
  RECORD_ID,
  SECOND_ATTACHMENT_ID,
  SECOND_FILE_ID,
  UNKNOWN_ATTACHMENT_ID,
  UNKNOWN_FILE_ID,
  UNKNOWN_RECORD_ID,
} from "./support/attachmentIds.ts";
import { AS_OWNER } from "./support/asOwner.ts";
import { CASHIER_ID, WASHER_ID } from "./support/employeeIds.ts";
import { SETUP_TIME } from "./support/setupTime.ts";
import { toAttachmentCreateCall } from "./support/toAttachmentCreateCall.ts";
import { toAttachmentDeleteCall } from "./support/toAttachmentDeleteCall.ts";
import { toAttachmentRowStatement } from "./support/toAttachmentRowStatement.ts";
import { toFileRowStatement } from "./support/toFileRowStatement.ts";
import { toHolderStatements } from "./support/toHolderStatements.ts";
import { toRecordStatements } from "./support/toRecordStatements.ts";

type TCaseOptions = { name: string; setup?: readonly string[]; caller?: typeof AS_OWNER };
type TBaseSetupOptions = { recordType: TAttachmentRecordType; ownerId?: string; uploadedBy?: string; deletedAt?: string };
type TLiveSetupOptions = { recordType: TAttachmentRecordType; ownerId?: string; createdBy?: string; deletedAt?: string };

const ATTACHMENT_TYPES = attachmentRecordTypeSchema.options;

const OWNER_COLUMN_TYPES: readonly TAttachmentRecordType[] = ["payment", "expense", "trip", "drawer_session", "loan"];

const AS_WASHER = { actorId: WASHER_ID, workspace: "owner" };

const LOGS_HOLDER = toHolderStatements(["inventory.logs"]);

const REMOVED_AT = { deletedAt: SETUP_TIME, deletedBy: OWNER_ID };

const toTarget = (recordType: string, recordId = RECORD_ID) => ({ recordType, recordId });

const toListCase = ({ name, query, setup, caller = AS_OWNER }: TCaseOptions & { query: TJson }) => ({ name, args: { query }, setup, ...caller });

const toCreateCase = ({ name, body, setup, caller = AS_OWNER }: TCaseOptions & { body: TJson }) => ({ name, args: { body }, setup, ...caller });

const toDeleteCase = ({ name, id, setup, caller = AS_OWNER }: TCaseOptions & { id: string | null }) => ({ name, args: { id }, setup, ...caller });

const toBaseSetup = ({ recordType, ownerId, uploadedBy, deletedAt }: TBaseSetupOptions) => [
  ...toRecordStatements({ recordType, id: RECORD_ID, ownerId, deletedAt }),
  toFileRowStatement({ id: FILE_ID, uploadedBy }),
];

const toLiveSetup = ({ recordType, ownerId, createdBy = OWNER_ID, deletedAt }: TLiveSetupOptions) => [
  ...toBaseSetup({ recordType, ownerId, uploadedBy: createdBy, deletedAt }),
  toAttachmentRowStatement({ id: ATTACHMENT_ID, recordType, recordId: RECORD_ID, fileId: FILE_ID, createdBy }),
];

const toHeldSetup = ({ codes, recordType, createdBy }: { codes: readonly string[]; recordType: TAttachmentRecordType; createdBy: string }) => [
  ...toHolderStatements(codes),
  ...toLiveSetup({ recordType, createdBy }),
];

const toBaseHeldSetup = ({ codes, recordType }: { codes: readonly string[]; recordType: TAttachmentRecordType }) => [
  ...toHolderStatements(codes),
  ...toBaseSetup({ recordType, uploadedBy: WASHER_ID }),
];

const REMOVED_PAIR_SETUP = [
  ...toBaseSetup({ recordType: "supplier" }),
  toAttachmentRowStatement({ id: ATTACHMENT_ID, recordType: "supplier", recordId: RECORD_ID, fileId: FILE_ID, createdBy: OWNER_ID, ...REMOVED_AT }),
];

const TWO_SUPPLIER_SETUP = [
  ...toBaseSetup({ recordType: "supplier" }),
  ...toRecordStatements({ recordType: "supplier", id: OTHER_RECORD_ID }),
  toFileRowStatement({ id: SECOND_FILE_ID }),
];

const toListedAttachmentRows = (rows: { id: string; recordType: TAttachmentRecordType; recordId: string; fileId: string; createdAt?: string }[]) =>
  rows.map((row) => toAttachmentRowStatement({ ...row, createdBy: OWNER_ID }));

const SAME_TIME_SETUP = [
  ...TWO_SUPPLIER_SETUP,
  ...toListedAttachmentRows([
    { id: SECOND_ATTACHMENT_ID, recordType: "supplier", recordId: RECORD_ID, fileId: SECOND_FILE_ID },
    { id: ATTACHMENT_ID, recordType: "supplier", recordId: RECORD_ID, fileId: FILE_ID },
  ]),
];

const EARLIER_HIGHER_ID_SETUP = [
  ...TWO_SUPPLIER_SETUP,
  ...toListedAttachmentRows([
    { id: ATTACHMENT_ID, recordType: "supplier", recordId: RECORD_ID, fileId: FILE_ID },
    { id: SECOND_ATTACHMENT_ID, recordType: "supplier", recordId: RECORD_ID, fileId: SECOND_FILE_ID, createdAt: "2025-12-31T00:00:00Z" },
  ]),
];

const REMOVED_AND_LIVE_SETUP = [
  ...TWO_SUPPLIER_SETUP,
  toAttachmentRowStatement({ id: ATTACHMENT_ID, recordType: "supplier", recordId: RECORD_ID, fileId: FILE_ID, createdBy: OWNER_ID }),
  toAttachmentRowStatement({
    id: SECOND_ATTACHMENT_ID,
    recordType: "supplier",
    recordId: RECORD_ID,
    fileId: SECOND_FILE_ID,
    createdBy: OWNER_ID,
    ...REMOVED_AT,
  }),
];

const OTHER_RECORD_SETUP = [
  ...TWO_SUPPLIER_SETUP,
  ...toListedAttachmentRows([
    { id: ATTACHMENT_ID, recordType: "supplier", recordId: RECORD_ID, fileId: FILE_ID },
    { id: SECOND_ATTACHMENT_ID, recordType: "supplier", recordId: OTHER_RECORD_ID, fileId: SECOND_FILE_ID },
  ]),
];

const OTHER_TYPE_SETUP = [
  ...TWO_SUPPLIER_SETUP,
  ...toListedAttachmentRows([
    { id: ATTACHMENT_ID, recordType: "supplier", recordId: RECORD_ID, fileId: FILE_ID },
    { id: SECOND_ATTACHMENT_ID, recordType: "customer", recordId: RECORD_ID, fileId: SECOND_FILE_ID },
  ]),
];

const SUPPLIER_LIVE_SETUP = toLiveSetup({ recordType: "supplier" });

const SUPPLIER_QUERY = toTarget("supplier");

const SUPPLIER_BODY = { ...toTarget("supplier"), fileId: FILE_ID };

const toTypeBody = (recordType: string) => ({ ...toTarget(recordType), fileId: FILE_ID });

export const attachmentCases: TCasesByFunction = {
  list_attachments: {
    ...rpcContract.list_attachments,
    races: [],
    cases: [
      ...ATTACHMENT_TYPES.map((recordType) =>
        toListCase({ name: `${recordType}: one attachment, as owner`, query: toTarget(recordType), setup: toLiveSetup({ recordType }) })
      ),
      toListCase({ name: "supplier: no attachments", query: SUPPLIER_QUERY, setup: toRecordStatements({ recordType: "supplier", id: RECORD_ID }) }),
      toListCase({ name: "two attachments with one created_at are ordered by id", query: SUPPLIER_QUERY, setup: SAME_TIME_SETUP }),
      toListCase({ name: "created_at comes before id", query: SUPPLIER_QUERY, setup: EARLIER_HIGHER_ID_SETUP }),
      toListCase({ name: "a removed attachment is left out", query: SUPPLIER_QUERY, setup: REMOVED_AND_LIVE_SETUP }),
      toListCase({ name: "an attachment of another record is left out", query: SUPPLIER_QUERY, setup: OTHER_RECORD_SETUP }),
      toListCase({ name: "an attachment of another type with the same record id is left out", query: SUPPLIER_QUERY, setup: OTHER_TYPE_SETUP }),
      toListCase({
        name: "manager sees canRemove true",
        query: toTarget("purchase_order"),
        setup: toHeldSetup({ codes: ["inventory.manage"], recordType: "purchase_order", createdBy: OWNER_ID }),
        caller: AS_WASHER,
      }),
      toListCase({
        name: "creator with edit sees canRemove true",
        query: toTarget("consumable"),
        setup: toHeldSetup({ codes: ["inventory.stock"], recordType: "consumable", createdBy: WASHER_ID }),
        caller: AS_WASHER,
      }),
      toListCase({
        name: "another person with edit sees canRemove false",
        query: toTarget("consumable"),
        setup: toHeldSetup({ codes: ["inventory.stock"], recordType: "consumable", createdBy: OWNER_ID }),
        caller: AS_WASHER,
      }),
      toListCase({
        name: "creator with view only sees canRemove false",
        query: SUPPLIER_QUERY,
        setup: toHeldSetup({ codes: ["inventory.view"], recordType: "supplier", createdBy: WASHER_ID }),
        caller: AS_WASHER,
      }),
      ...OWNER_COLUMN_TYPES.map((recordType) =>
        toListCase({
          name: `${recordType}: the person on the record, no permissions`,
          query: toTarget(recordType),
          setup: [...LOGS_HOLDER, ...toLiveSetup({ recordType, ownerId: WASHER_ID })],
          caller: AS_WASHER,
        })
      ),
      ...ATTACHMENT_TYPES.map((recordType) =>
        toListCase({
          name: `${recordType}: no access`,
          query: toTarget(recordType),
          setup: [...LOGS_HOLDER, ...toLiveSetup({ recordType })],
          caller: AS_WASHER,
        })
      ),
      toListCase({
        name: "a caller with view only gets canAdd false",
        query: SUPPLIER_QUERY,
        setup: toHeldSetup({ codes: ["inventory.view"], recordType: "supplier", createdBy: OWNER_ID }),
        caller: AS_WASHER,
      }),
      toListCase({ name: "unknown record", query: toTarget("supplier", UNKNOWN_RECORD_ID) }),
      toListCase({ name: "unknown type", query: toTarget("vehicle"), setup: SUPPLIER_LIVE_SETUP }),
      toListCase({ name: "type is a number", query: { recordType: 5, recordId: RECORD_ID }, setup: SUPPLIER_LIVE_SETUP }),
      toListCase({ name: "type is missing", query: { recordId: RECORD_ID }, setup: SUPPLIER_LIVE_SETUP }),
      toListCase({ name: "recordId is not a uuid", query: toTarget("supplier", "not-a-uuid"), setup: SUPPLIER_LIVE_SETUP }),
      toListCase({ name: "recordId in uppercase", query: toTarget("supplier", RECORD_ID.toUpperCase()), setup: SUPPLIER_LIVE_SETUP }),
      toListCase({ name: "recordId is null", query: { recordType: "supplier", recordId: null }, setup: SUPPLIER_LIVE_SETUP }),
      toListCase({ name: "query is null", query: null, setup: SUPPLIER_LIVE_SETUP }),
      toListCase({ name: "query is {}", query: {}, setup: SUPPLIER_LIVE_SETUP }),
      toListCase({ name: "query is text", query: "supplier", setup: SUPPLIER_LIVE_SETUP }),
      toListCase({ name: "extra query key", query: { ...SUPPLIER_QUERY, extra: "x" } }),
      toListCase({
        name: "deleted record: record row has deleted_at set",
        query: toTarget("expense"),
        setup: toLiveSetup({ recordType: "expense", deletedAt: SETUP_TIME }),
      }),
    ],
  },
  create_attachment: {
    ...rpcContract.create_attachment,
    cases: [
      ...ATTACHMENT_TYPES.map((recordType) =>
        toCreateCase({ name: `${recordType}: success`, body: toTypeBody(recordType), setup: toBaseSetup({ recordType }) })
      ),
      toCreateCase({ name: "unknown record", body: { ...SUPPLIER_BODY, recordId: UNKNOWN_RECORD_ID }, setup: [toFileRowStatement({ id: FILE_ID })] }),
      toCreateCase({
        name: "view only",
        body: SUPPLIER_BODY,
        setup: [...toHolderStatements(["inventory.view"]), ...toBaseSetup({ recordType: "supplier", uploadedBy: WASHER_ID })],
        caller: AS_WASHER,
      }),
      toCreateCase({
        name: "no access",
        body: SUPPLIER_BODY,
        setup: toBaseHeldSetup({ codes: ["inventory.logs"], recordType: "supplier" }),
        caller: AS_WASHER,
      }),
      toCreateCase({
        name: "the person on a loan",
        body: toTypeBody("loan"),
        setup: [...LOGS_HOLDER, ...toBaseSetup({ recordType: "loan", ownerId: WASHER_ID, uploadedBy: WASHER_ID })],
        caller: AS_WASHER,
      }),
      toCreateCase({
        name: "the person on a payment",
        body: toTypeBody("payment"),
        setup: [...LOGS_HOLDER, ...toBaseSetup({ recordType: "payment", ownerId: WASHER_ID, uploadedBy: WASHER_ID })],
        caller: AS_WASHER,
      }),
      toCreateCase({ name: "file is unknown", body: SUPPLIER_BODY, setup: toRecordStatements({ recordType: "supplier", id: RECORD_ID }) }),
      toCreateCase({
        name: "file was uploaded by someone else",
        body: SUPPLIER_BODY,
        setup: toBaseSetup({ recordType: "supplier", uploadedBy: CASHIER_ID }),
      }),
      toCreateCase({ name: "the same file and record twice", body: SUPPLIER_BODY, setup: SUPPLIER_LIVE_SETUP }),
      toCreateCase({
        name: "the same file on two records",
        body: SUPPLIER_BODY,
        setup: [
          ...TWO_SUPPLIER_SETUP,
          toAttachmentRowStatement({ id: ATTACHMENT_ID, recordType: "supplier", recordId: OTHER_RECORD_ID, fileId: FILE_ID, createdBy: OWNER_ID }),
        ],
      }),
      toCreateCase({ name: "again after removal", body: SUPPLIER_BODY, setup: REMOVED_PAIR_SETUP }),
      toCreateCase({
        name: "bad type and bad record and bad file name the type",
        body: { recordType: "vehicle", recordId: "not-a-uuid", fileId: "not-a-uuid" },
        setup: toBaseSetup({ recordType: "supplier" }),
      }),
      toCreateCase({
        name: "good type, bad record and bad file name the record",
        body: { recordType: "supplier", recordId: "not-a-uuid", fileId: "not-a-uuid" },
        setup: toBaseSetup({ recordType: "supplier" }),
      }),
      toCreateCase({
        name: "good type and record, bad file names the file",
        body: { ...SUPPLIER_BODY, fileId: "not-a-uuid" },
        setup: toBaseSetup({ recordType: "supplier" }),
      }),
      toCreateCase({
        name: "no access and a bad file together answer 404",
        body: { ...SUPPLIER_BODY, fileId: UNKNOWN_FILE_ID },
        setup: toBaseHeldSetup({ codes: ["inventory.logs"], recordType: "supplier" }),
        caller: AS_WASHER,
      }),
      toCreateCase({ name: "body is null", body: null, setup: toBaseSetup({ recordType: "supplier" }) }),
      toCreateCase({ name: "body is text", body: "supplier", setup: toBaseSetup({ recordType: "supplier" }) }),
      toCreateCase({ name: "body is a list", body: [SUPPLIER_BODY], setup: toBaseSetup({ recordType: "supplier" }) }),
      toCreateCase({ name: "recordType missing", body: { recordId: RECORD_ID, fileId: FILE_ID }, setup: toBaseSetup({ recordType: "supplier" }) }),
      toCreateCase({ name: "fileId is a number", body: { ...SUPPLIER_BODY, fileId: 5 }, setup: toBaseSetup({ recordType: "supplier" }) }),
      toCreateCase({
        name: "fileId in uppercase",
        body: { ...SUPPLIER_BODY, fileId: FILE_ID.toUpperCase() },
        setup: toBaseSetup({ recordType: "supplier" }),
      }),
      toCreateCase({ name: "extra key in body", body: { ...SUPPLIER_BODY, extra: "x" } }),
      toCreateCase({
        name: "deleted record: record row has deleted_at set",
        body: toTypeBody("expense"),
        setup: toBaseSetup({ recordType: "expense", deletedAt: SETUP_TIME }),
      }),
    ],
    races: [
      {
        name: "two creates of the same file and record",
        setup: toBaseSetup({ recordType: "supplier" }),
        first: toAttachmentCreateCall({ recordType: "supplier", recordId: RECORD_ID, fileId: FILE_ID }),
        second: toAttachmentCreateCall({ recordType: "supplier", recordId: RECORD_ID, fileId: FILE_ID }),
      },
      {
        name: "create, then delete of the same pair",
        setup: SUPPLIER_LIVE_SETUP,
        first: toAttachmentCreateCall({ recordType: "supplier", recordId: RECORD_ID, fileId: FILE_ID }),
        second: toAttachmentDeleteCall({ id: ATTACHMENT_ID }),
      },
    ],
  },
  delete_attachment: {
    ...rpcContract.delete_attachment,
    cases: [
      ...ATTACHMENT_TYPES.map((recordType) => toDeleteCase({ name: `${recordType}: success`, id: ATTACHMENT_ID, setup: toLiveSetup({ recordType }) })),
      toDeleteCase({
        name: "manager removes",
        id: ATTACHMENT_ID,
        setup: toHeldSetup({ codes: ["inventory.manage"], recordType: "purchase_order", createdBy: OWNER_ID }),
        caller: AS_WASHER,
      }),
      toDeleteCase({
        name: "creator with edit removes",
        id: ATTACHMENT_ID,
        setup: toHeldSetup({ codes: ["inventory.stock"], recordType: "consumable", createdBy: WASHER_ID }),
        caller: AS_WASHER,
      }),
      toDeleteCase({
        name: "another person with edit and no manage: 403",
        id: ATTACHMENT_ID,
        setup: toHeldSetup({ codes: ["inventory.stock"], recordType: "consumable", createdBy: OWNER_ID }),
        caller: AS_WASHER,
      }),
      toDeleteCase({
        name: "a creator who lost access gets 403, not 404",
        id: ATTACHMENT_ID,
        setup: toHeldSetup({ codes: ["inventory.logs"], recordType: "supplier", createdBy: WASHER_ID }),
        caller: AS_WASHER,
      }),
      toDeleteCase({
        name: "someone without access: 404",
        id: ATTACHMENT_ID,
        setup: toHeldSetup({ codes: ["inventory.logs"], recordType: "supplier", createdBy: OWNER_ID }),
        caller: AS_WASHER,
      }),
      toDeleteCase({
        name: "the person on a payment who created it removes it",
        id: ATTACHMENT_ID,
        setup: [...LOGS_HOLDER, ...toLiveSetup({ recordType: "payment", ownerId: WASHER_ID, createdBy: WASHER_ID })],
        caller: AS_WASHER,
      }),
      toDeleteCase({
        name: "the person on a loan who created it: 403",
        id: ATTACHMENT_ID,
        setup: [...LOGS_HOLDER, ...toLiveSetup({ recordType: "loan", ownerId: WASHER_ID, createdBy: WASHER_ID })],
        caller: AS_WASHER,
      }),
      toDeleteCase({ name: "unknown id", id: UNKNOWN_ATTACHMENT_ID, setup: SUPPLIER_LIVE_SETUP }),
      toDeleteCase({ name: "id is null", id: null, setup: SUPPLIER_LIVE_SETUP }),
      toDeleteCase({ name: "id in uppercase", id: ATTACHMENT_ID.toUpperCase(), setup: SUPPLIER_LIVE_SETUP }),
      toDeleteCase({ name: "already removed", id: ATTACHMENT_ID, setup: REMOVED_PAIR_SETUP }),
      toDeleteCase({ name: "id is not a uuid", id: "not-a-uuid", setup: SUPPLIER_LIVE_SETUP }),
      toDeleteCase({
        name: "deleted record: record row has deleted_at set",
        id: ATTACHMENT_ID,
        setup: toLiveSetup({ recordType: "expense", deletedAt: SETUP_TIME }),
      }),
    ],
    races: [
      {
        name: "two deletes of the same attachment",
        setup: SUPPLIER_LIVE_SETUP,
        first: toAttachmentDeleteCall({ id: ATTACHMENT_ID }),
        second: toAttachmentDeleteCall({ id: ATTACHMENT_ID }),
      },
      {
        name: "delete, then create of the same pair",
        setup: SUPPLIER_LIVE_SETUP,
        first: toAttachmentDeleteCall({ id: ATTACHMENT_ID }),
        second: toAttachmentCreateCall({ recordType: "supplier", recordId: RECORD_ID, fileId: FILE_ID }),
      },
    ],
  },
};
