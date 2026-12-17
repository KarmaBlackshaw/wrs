import { readFileSync } from "node:fs";
import { argv, env, exit, stderr, stdout } from "node:process";
import {
  SMOKE_CASES,
  type TSmokeCase,
  type TSmokeExpect,
  type TSmokeUser,
} from "../supabase/tests/rest/smoke.cases.ts";

type TArgs = { only?: Set<string>; isHelp: boolean };

type TConnection = { baseUrl: string; anonKey: string };

type TOutcome = { status: number; code?: string; isShapeMatch: boolean };

const USAGE = `Usage: node --env-file-if-exists=.env scripts/db-smoke.ts [--only <fn,...>]

Calls every api function over the hosted REST API as each role and checks status and error code.
Needs SUPABASE_ANON_KEY (gitignored .env) and a project ref (SUPABASE_PROJECT_REF or supabase/.temp/project-ref).
Sends only reads and requests that validation rejects; the hosted database is shared.

Exit codes: 0 pass, 1 failure, 2 refused before sending.
`;

const PROJECT_REF_FILE = "supabase/.temp/project-ref";
const SMOKE_PASSWORD = "wrs12345";
const PAGE_KEYS = ["items", "total", "page", "pageSize"];

function refuse(message: string): never {
  stderr.write(`db-smoke: ${message}\n`);
  exit(2);
}

function parseArgs(args: string[]): TArgs {
  const parsed: TArgs = { isHelp: false };
  const queue = [...args];

  for (let arg = queue.shift(); arg != null; arg = queue.shift()) {
    if (arg === "--help") {
      parsed.isHelp = true;
    } else if (arg === "--only") {
      const list = queue.shift();

      if (list == null || list.startsWith("--")) {
        refuse(`--only needs a function list\n\n${USAGE}`);
      }

      parsed.only = new Set(list.split(",").filter((fn) => fn !== ""));
    } else {
      refuse(`unexpected argument "${arg}"\n\n${USAGE}`);
    }
  }

  return parsed;
}

function readRefFile(): string | undefined {
  try {
    return readFileSync(PROJECT_REF_FILE, "utf8").trim();
  } catch {
    return undefined;
  }
}

function readConnection(): TConnection {
  const anonKey = env.SUPABASE_ANON_KEY;

  if (anonKey == null || anonKey === "") {
    refuse("SUPABASE_ANON_KEY is not set (add it to the gitignored .env)");
  }

  const ref = [env.SUPABASE_PROJECT_REF, readRefFile()].find(
    (value) => value != null && value !== "",
  );

  if (ref == null) {
    refuse(`no project ref (set SUPABASE_PROJECT_REF or run supabase link)`);
  }

  return { baseUrl: `https://${ref}.supabase.co`, anonKey };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value != null && !Array.isArray(value);
}

function parseBody(text: string): unknown {
  if (text === "") {
    return null;
  }

  try {
    const body: unknown = JSON.parse(text);

    return body;
  } catch {
    return text;
  }
}

function readCode(body: unknown): string | undefined {
  return isRecord(body) && typeof body.code === "string"
    ? body.code
    : undefined;
}

function matchesShape(
  body: unknown,
  shape: TSmokeExpect["shape"] | undefined,
): boolean {
  if (shape === "null") {
    return body === null;
  }

  if (shape === "array") {
    return Array.isArray(body);
  }

  if (shape === "object") {
    return isRecord(body);
  }

  if (shape === "page") {
    return (
      isRecord(body) &&
      Array.isArray(body.items) &&
      PAGE_KEYS.every((key) => key in body)
    );
  }

  return true;
}

async function signIn({
  connection,
  user,
}: {
  connection: TConnection;
  user: TSmokeUser;
}): Promise<string | undefined> {
  const response = await fetch(
    `${connection.baseUrl}/auth/v1/token?grant_type=password`,
    {
      method: "POST",
      headers: {
        apikey: connection.anonKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email: `${user}@wrs.invalid`,
        password: SMOKE_PASSWORD,
      }),
    },
  );
  const payload: unknown = await response.json();

  if (isRecord(payload) && typeof payload.access_token === "string") {
    return payload.access_token;
  }

  stderr.write(`db-smoke: login failed for ${user} (${response.status})\n`);

  return undefined;
}

async function signInAll({
  connection,
  users,
}: {
  connection: TConnection;
  users: TSmokeUser[];
}): Promise<Map<TSmokeUser, string>> {
  const jwts = new Map<TSmokeUser, string>();

  await Promise.all(
    users.map(async (user) => {
      const jwt = await signIn({ connection, user });

      if (jwt != null) {
        jwts.set(user, jwt);
      }
    }),
  );

  return jwts;
}

async function call({
  smokeCase,
  connection,
  token,
}: {
  smokeCase: TSmokeCase;
  connection: TConnection;
  token: string;
}): Promise<TOutcome> {
  const response = await fetch(
    `${connection.baseUrl}/rest/v1/rpc/${smokeCase.fn}`,
    {
      method: "POST",
      headers: {
        apikey: connection.anonKey,
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        ...(smokeCase.workspace == null
          ? {}
          : { "x-workspace": smokeCase.workspace }),
      },
      body: JSON.stringify(smokeCase.args),
    },
  );
  const text = await response.text();
  const body = parseBody(text);

  return {
    status: response.status,
    code: readCode(body),
    isShapeMatch: matchesShape(body, smokeCase.expect.shape),
  };
}

function isPassing(
  { status, code, isShapeMatch }: TOutcome,
  expected: TSmokeExpect,
): boolean {
  return (
    status === expected.status &&
    (expected.code == null || code === expected.code) &&
    isShapeMatch
  );
}

function describeExpect({ status, code, shape }: TSmokeExpect): string {
  return [status, code, shape].filter((part) => part != null).join(" ");
}

function formatLine({
  smokeCase,
  outcome,
  isPass,
}: {
  smokeCase: TSmokeCase;
  outcome: TOutcome | undefined;
  isPass: boolean;
}): string {
  const who =
    smokeCase.workspace == null
      ? smokeCase.user
      : `${smokeCase.user}/${smokeCase.workspace}`;

  const got =
    outcome == null
      ? "no response"
      : [outcome.status, outcome.code].filter((part) => part != null).join(" ");
  const base = `${isPass ? "PASS" : "FAIL"} ${smokeCase.fn} ${who} → ${got}`;

  return isPass
    ? base
    : `${base} (expected ${describeExpect(smokeCase.expect)})`;
}

const args = parseArgs(argv.slice(2));

if (args.isHelp) {
  stdout.write(USAGE);
  exit(0);
}

const unsafe = SMOKE_CASES.filter(
  ({ kind, expect }) => kind === "reject" && expect.status < 400,
);

if (unsafe.length > 0) {
  refuse(
    `refused, reject case expects a status below 400, nothing sent:\n${unsafe
      .map(({ fn, user }) => `${fn} ${user}`)
      .join("\n")}`,
  );
}

const knownFns = new Set(SMOKE_CASES.map(({ fn }) => fn));
const unknownFns = [...(args.only ?? [])].filter((fn) => !knownFns.has(fn));

if (unknownFns.length > 0) {
  refuse(`no case for ${unknownFns.join(", ")}`);
}

const selected = SMOKE_CASES.filter(
  ({ fn }) => args.only == null || args.only.has(fn),
);
const connection = readConnection();

const users = [
  ...new Set(selected.flatMap(({ user }) => (user === "anon" ? [] : [user]))),
];
const jwts = await signInAll({ connection, users });

const failedFns = new Set<string>();
let passCount = 0;

for (const smokeCase of selected) {
  const token =
    smokeCase.user === "anon" ? connection.anonKey : jwts.get(smokeCase.user);

  const outcome =
    token == null ? undefined : await call({ smokeCase, connection, token });
  const isPass = outcome != null && isPassing(outcome, smokeCase.expect);

  stdout.write(`${formatLine({ smokeCase, outcome, isPass })}\n`);

  if (isPass) {
    passCount += 1;
  } else {
    failedFns.add(smokeCase.fn);
  }
}

if (failedFns.size > 0) {
  stdout.write(`\ndb-smoke: FAIL ${[...failedFns].join(", ")}\n`);
  exit(1);
}

stdout.write(`\ndb-smoke: PASS ${passCount}\n`);
