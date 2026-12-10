import { existsSync, readdirSync, readFileSync } from "node:fs";
import { extname, join, parse } from "node:path";
import { argv, env, exit, stderr, stdout } from "node:process";

const SEED_DIR = "supabase/seed/files";
const PROJECT_REF_FILE = "supabase/.temp/project-ref";
const BUCKET = "files";
const FILE_ID_GROUP = 34;

const CONTENT_TYPES: Record<string, string> = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".heic": "image/heic",
};

type TSeedFile = { path: string; objectName: string; contentType: string };

const seedId = ({ group, n }: { group: number; n: number }) =>
  `00000000-0000-4000-8000-${String(group).padStart(4, "0")}${String(n).padStart(8, "0")}`;

const fail = (message: string): never => {
  stderr.write(`seed-storage: ${message}\n`);

  return exit(1);
};

const readProjectRef = () => {
  const fromEnv = env.SUPABASE_PROJECT_REF?.trim();

  if (fromEnv) {
    return fromEnv;
  }

  if (existsSync(PROJECT_REF_FILE)) {
    const fromFile = readFileSync(PROJECT_REF_FILE, "utf8").trim();

    if (fromFile) {
      return fromFile;
    }
  }

  return fail(
    "project ref missing: set SUPABASE_PROJECT_REF or run supabase link",
  );
};

const planUploads = (): TSeedFile[] =>
  readdirSync(SEED_DIR)
    .sort()
    .map((fileName) => {
      const { name } = parse(fileName);
      const contentType = CONTENT_TYPES[extname(fileName).toLowerCase()];

      if (!/^\d+$/.test(name)) {
        return fail(`${fileName}: file name must be the numeric seed id`);
      }

      if (!contentType) {
        return fail(`${fileName}: unsupported extension`);
      }

      return {
        path: join(SEED_DIR, fileName),
        objectName: seedId({ group: FILE_ID_GROUP, n: Number(name) }),
        contentType,
      };
    });

const upload = async ({
  baseUrl,
  serviceKey,
  file,
}: {
  baseUrl: string;
  serviceKey: string;
  file: TSeedFile;
}) => {
  try {
    const response = await fetch(
      `${baseUrl}/storage/v1/object/${BUCKET}/${file.objectName}`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${serviceKey}`,
          apikey: serviceKey,
          "Content-Type": file.contentType,
          "x-upsert": "true",
        },
        body: readFileSync(file.path),
      },
    );

    if (!response.ok) {
      const detail = await response.text();

      return fail(
        `${file.objectName}: upload failed (${response.status}) ${detail}`,
      );
    }
  } catch {
    return fail(`${file.objectName}: network error`);
  }

  stdout.write(`uploaded ${BUCKET}/${file.objectName}\n`);
};

const main = async () => {
  const isDryRun = argv.includes("--dry-run");
  const files = planUploads();

  if (isDryRun) {
    for (const file of files) {
      stdout.write(
        `would upload ${file.path} -> ${BUCKET}/${file.objectName} (${file.contentType})\n`,
      );
    }

    return;
  }

  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!serviceKey) {
    return fail(
      "SUPABASE_SERVICE_ROLE_KEY missing: set it in the gitignored .env",
    );
  }

  const baseUrl = `https://${readProjectRef()}.supabase.co`;

  for (const file of files) {
    await upload({ baseUrl, serviceKey, file });
  }
};

try {
  await main();
} catch {
  fail("unexpected error");
}
