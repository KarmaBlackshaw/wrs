import type { z } from "zod";

export const toItemSchemas = (leaves: readonly z.core.JSONSchema.JSONSchema[]) =>
  leaves.flatMap<z.core.JSONSchema._JSONSchema>((leaf) => (Array.isArray(leaf.items) ? [] : (leaf.items ?? [])));
