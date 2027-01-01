import { describe, expect, test } from "vitest";
import { fileTooLarge } from "../../../../lib/errors/fileTooLarge.ts";
import { fileTypeNotAllowed } from "../../../../lib/errors/fileTypeNotAllowed.ts";
import { notFound } from "../../../../lib/errors/notFound.ts";
import { roleForbidden } from "../../../../lib/errors/roleForbidden.ts";

describe("file errors", () => {
  test.each([
    { make: notFound, statusCode: 404, code: "not_found", message: "Not found." },
    { make: roleForbidden, statusCode: 403, code: "auth.role_forbidden", message: "Your role can't do this." },
    { make: fileTooLarge, statusCode: 422, code: "file.too_large", message: "The file is larger than 10 MB." },
    {
      make: fileTypeNotAllowed,
      statusCode: 422,
      code: "file.type_not_allowed",
      message: "Only images (PNG, JPEG, WebP, HEIC) and PDFs can be uploaded.",
    },
  ])("$code answers $statusCode with its message", ({ make, statusCode, code, message }) => {
    const error = make();

    expect({ statusCode: error.statusCode, ...error.body }).toStrictEqual({ statusCode, code, message });
  });
});
