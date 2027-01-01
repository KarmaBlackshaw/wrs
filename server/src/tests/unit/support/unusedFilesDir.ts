import { tmpdir } from "node:os";
import { join } from "node:path";

export const UNUSED_FILES_DIR = join(tmpdir(), "wrs-files-that-do-not-exist");
