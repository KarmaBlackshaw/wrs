import { DomainError } from "./domainError.ts";

export const fileTypeNotAllowed = () =>
  new DomainError({ statusCode: 422, code: "file.type_not_allowed", message: "Only images (PNG, JPEG, WebP, HEIC) and PDFs can be uploaded." });
