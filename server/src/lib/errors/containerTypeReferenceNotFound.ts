import { referenceNotFound } from "./referenceNotFound.ts";

export const containerTypeReferenceNotFound = (code: string) =>
  referenceNotFound({ message: `Container type ${code} does not exist.`, field: "containerType" });
