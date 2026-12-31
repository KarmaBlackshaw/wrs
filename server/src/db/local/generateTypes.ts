import type { Kysely } from "kysely";
import { generate, PostgresDialect as CodegenPostgresDialect } from "kysely-codegen";
import type { TDatabase } from "../createDb.ts";

export const generateTypes = (db: Kysely<TDatabase>) =>
  generate({
    db,
    dialect: new CodegenPostgresDialect({ defaultSchemas: ["public"] }),
    typeMapping: { date: "string", int8: "number", numeric: "number" },
    outFile: null,
  });
