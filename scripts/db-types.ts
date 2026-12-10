import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const OUTPUT = "ui/src/types/database.gen.ts";

const types = execFileSync("npx", ["supabase", "gen", "types", "typescript", "--linked", "--schema", "api"], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });

writeFileSync(OUTPUT, types);
execFileSync("npx", ["prettier", "--write", OUTPUT], { stdio: "inherit" });
