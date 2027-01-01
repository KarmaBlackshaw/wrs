import { DomainError } from "./domainError.ts";

export const fileTooLarge = () => new DomainError({ statusCode: 422, code: "file.too_large", message: "The file is larger than 10 MB." });
