import { DomainError } from "./domainError.ts";

export const receiptCategoryNotFound = () => new DomainError({ statusCode: 404, code: "not_found", message: "Category not found." });
