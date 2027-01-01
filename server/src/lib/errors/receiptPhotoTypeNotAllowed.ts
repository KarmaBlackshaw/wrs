import { DomainError } from "./domainError.ts";

export const receiptPhotoTypeNotAllowed = () =>
  new DomainError({
    statusCode: 422,
    code: "file.type_not_allowed",
    message: "Receipt photos must be JPEG, PNG or WebP images.",
    details: { field: "fileId" },
  });
