import { fileURLToPath } from "node:url";

export const SUPABASE_DIR = fileURLToPath(new URL("../../../../../supabase/", import.meta.url));
