import { rpcContract } from "@wrs/contract/rpc/index";
import { OWNER_ID } from "../constants/employees.ts";
import type { TCasesByFunction, TJson } from "../types.ts";
import { toActiveStatement } from "../build/toActiveStatement.ts";
import { FILE_ID, UNKNOWN_FILE_ID } from "./support/attachmentIds.ts";
import { AS_OWNER } from "./support/asOwner.ts";
import { CASHIER_ID, WASHER_ID } from "./support/employeeIds.ts";
import { toFileNameCases } from "./support/toFileNameCases.ts";
import { toFileRowStatement } from "./support/toFileRowStatement.ts";
import { toHolderStatements } from "./support/toHolderStatements.ts";
import { toUploadStatement } from "./support/toUploadStatement.ts";

type TCaseOptions = { name: string; body: TJson; setup?: readonly string[]; caller?: typeof AS_OWNER };

const MAX_SIZE = 10485760;

const ALLOWED_MIMES = ["image/png", "image/jpeg", "image/webp", "image/heic", "application/pdf"];

const AS_WASHER = { actorId: WASHER_ID, workspace: "owner" };

const DEFAULT_UPLOAD = toUploadStatement({ id: FILE_ID, mime: "image/png", size: 10 });

const NAMED_BODY = { id: FILE_ID, originalName: "counter.png" };

const toCreateCase = ({ name, body, setup = [DEFAULT_UPLOAD], caller = AS_OWNER }: TCaseOptions) => ({ name, args: { body }, setup, ...caller });

const toUploadCase = ({ name, mime, size }: { name: string; mime?: string; size?: number | string }) =>
  toCreateCase({ name, body: NAMED_BODY, setup: [toUploadStatement({ id: FILE_ID, mime, size })] });

const RACE_CALL = { fn: "create_file", args: { body: { id: FILE_ID, originalName: "a.png" } }, ...AS_OWNER };

export const fileCases: TCasesByFunction = {
  create_file: {
    ...rpcContract.create_file,
    cases: [
      ...ALLOWED_MIMES.map((mime) => toUploadCase({ name: mime, mime, size: 10 })),
      toUploadCase({ name: "upload has no type: 422 file.type_not_allowed", size: 10 }),
      toUploadCase({ name: "image/gif: 422", mime: "image/gif", size: 10 }),
      toUploadCase({ name: "size 0", mime: "image/png", size: 0 }),
      toUploadCase({ name: `size ${MAX_SIZE}`, mime: "image/png", size: MAX_SIZE }),
      toUploadCase({ name: `size ${MAX_SIZE + 1}: 422 file.too_large`, mime: "image/png", size: MAX_SIZE + 1 }),
      toUploadCase({ name: "size is not a number: the upload is left out, 404", mime: "image/png", size: "big" }),
      toUploadCase({ name: "size is missing: the upload is left out, 404", mime: "image/png" }),
      toUploadCase({ name: "wrong type and too large: the type is named", mime: "image/gif", size: MAX_SIZE + 1 }),
      toCreateCase({ name: "unknown id: 404", body: { ...NAMED_BODY, id: UNKNOWN_FILE_ID }, setup: [] }),
      toCreateCase({
        name: "id already registered: 409 conflict",
        body: NAMED_BODY,
        setup: [toFileRowStatement({ id: FILE_ID }), DEFAULT_UPLOAD],
      }),
      toCreateCase({ name: "id in uppercase: the answer has it in lowercase", body: { ...NAMED_BODY, id: FILE_ID.toUpperCase() } }),
      toCreateCase({ name: "id is null", body: { ...NAMED_BODY, id: null } }),
      toCreateCase({ name: "id is not a uuid", body: { ...NAMED_BODY, id: "not-a-uuid" } }),
      toCreateCase({ name: "id is missing", body: { originalName: NAMED_BODY.originalName } }),
      toCreateCase({ name: "id is a number", body: { ...NAMED_BODY, id: 5 } }),
      ...toFileNameCases({ toCase: (name, originalName) => toCreateCase({ name, body: { id: FILE_ID, originalName } }) }),
      toCreateCase({ name: "name is missing", body: { id: FILE_ID } }),
      toCreateCase({ name: "bad id and bad name: the id is named first", body: { id: "not-a-uuid", originalName: 5 } }),
      toCreateCase({
        name: "upload of someone else: uploadedBy is the caller",
        body: NAMED_BODY,
        setup: [toUploadStatement({ id: FILE_ID, mime: "image/png", size: 10, uploaderId: CASHIER_ID })],
      }),
      toCreateCase({
        name: "a caller with no permission succeeds",
        body: NAMED_BODY,
        setup: [...toHolderStatements([]), DEFAULT_UPLOAD],
        caller: AS_WASHER,
      }),
      toCreateCase({
        name: "inactive caller",
        body: NAMED_BODY,
        setup: [toActiveStatement({ actorId: WASHER_ID, isActive: false }), DEFAULT_UPLOAD],
        caller: AS_WASHER,
      }),
      toCreateCase({
        name: "mime, size and uploadedBy are ignored",
        body: { ...NAMED_BODY, mime: "image/gif", size: 99999999999, uploadedBy: OWNER_ID },
      }),
      toCreateCase({ name: "body is null", body: null }),
      toCreateCase({ name: "body is text", body: "counter.png" }),
      toCreateCase({ name: "body is a list", body: [NAMED_BODY] }),
    ],
    races: [{ name: "two creates of the same id", setup: [DEFAULT_UPLOAD], first: RACE_CALL, second: RACE_CALL }],
  },
};
