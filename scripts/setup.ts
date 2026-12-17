import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { argv, env, exit, stderr, stdout } from "node:process";

const ENV_FILE = "ui/.env.local";
const PROJECT_REF_FILE = "supabase/.temp/project-ref";

const USAGE = `Usage: node scripts/setup.ts [--project-ref <ref>] [--force]

Writes ${ENV_FILE} with VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY for the hosted project.
The ref comes from --project-ref, then SUPABASE_PROJECT_REF, then ${PROJECT_REF_FILE} (written by \`npx supabase link\`).
Needs a logged-in CLI (\`npx supabase login\`). An existing ${ENV_FILE} is kept unless --force is given.
`;

const MANUAL_ROUTE = `Log in first with \`npx supabase login\`, or fill ${ENV_FILE} by hand:
  Dashboard → Project Settings → API Keys → copy the project URL and the publishable key into
  VITE_SUPABASE_URL=https://<ref>.supabase.co
  VITE_SUPABASE_PUBLISHABLE_KEY=<publishable key>
`;

function fail(message: string): never {
  stderr.write(`${message}\n`);
  exit(1);
}

function readFlag(name: string) {
  const index = argv.indexOf(name);

  return index === -1 ? undefined : argv[index + 1];
}

function readProjectRef() {
  const ref = readFlag("--project-ref") ?? env.SUPABASE_PROJECT_REF;

  if (ref != null && ref !== "") {
    return ref;
  }

  if (existsSync(PROJECT_REF_FILE)) {
    return readFileSync(PROJECT_REF_FILE, "utf8").trim();
  }

  return fail(`No project ref. Pass --project-ref, set SUPABASE_PROJECT_REF or run \`npx supabase link\`.\n\n${USAGE}`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value != null && !Array.isArray(value);
}

function readApiKeys(ref: string) {
  try {
    const output = execFileSync("npx", ["supabase", "projects", "api-keys", "--project-ref", ref, "-o", "json"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    const parsed: unknown = JSON.parse(output);

    return Array.isArray(parsed) ? parsed.filter(isRecord) : [];
  } catch {
    return fail(`Couldn't read the project's API keys.\n\n${MANUAL_ROUTE}`);
  }
}

function pickPublishableKey(keys: Record<string, unknown>[]) {
  const publishable = keys.find((key) => key.type === "publishable") ?? keys.find((key) => key.id === "anon");
  const apiKey = publishable?.api_key;

  return typeof apiKey === "string" && apiKey !== "" ? apiKey : fail(`The project has no publishable key.\n\n${MANUAL_ROUTE}`);
}

if (argv.includes("--help")) {
  stdout.write(USAGE);
  exit(0);
}

if (existsSync(ENV_FILE) && !argv.includes("--force")) {
  stdout.write(`${ENV_FILE} already exists. Pass --force to rewrite it.\n`);
  exit(0);
}

const ref = readProjectRef();
const publishableKey = pickPublishableKey(readApiKeys(ref));

writeFileSync(ENV_FILE, `VITE_SUPABASE_URL=https://${ref}.supabase.co\nVITE_SUPABASE_PUBLISHABLE_KEY=${publishableKey}\n`);
stdout.write(`Wrote ${ENV_FILE}\n\nNext:\n  npm run dev\n`);
