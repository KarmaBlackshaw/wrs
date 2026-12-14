import { execFileSync } from "node:child_process";
import { globSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { argv, exit, stderr, stdout } from "node:process";
import { pathToFileURL } from "node:url";

import { E2E_USERS } from "./users.ts";
import { writeFixture } from "./qa-support.mjs";
import { scrubRpc } from "./rpc.ts";
import type { TWriteCapture } from "./writes.ts";

const FIXTURES_DIR = "src/tests/e2e/fixtures";

const USAGE = `Usage: npm run e2e:capture-writes [-- --only <fixture,...>]

Captures the response of every write RPC listed in src/tests/e2e/**/writes.ts from the hosted project.
Each call runs as its user and workspace inside a subtransaction that is always rolled back, inside a
transaction that is rolled back too, so nothing is ever written. Needs the linked Supabase CLI.
`;

const ARG_TAG = "$e2e_arg$";

const SQL_TAG = "$e2e_sql$";

// Mirrors how PostgREST turns a native SQLSTATE into an HTTP status; app.raise_error carries its own.
const SQLSTATE_STATUS: Record<string, number> = {
  "23505": 409,
  "23503": 409,
  "42501": 403,
  P0001: 400,
  "22P02": 400,
  "22023": 400,
  "23514": 400,
  "23502": 400,
  "22001": 400,
  "22007": 400,
  "22008": 400,
};

const PRELUDE = `begin;
set local role postgres;
set local search_path = "$user", public, extensions;
set local lock_timeout = '10s';
set local statement_timeout = '60s';
create function pg_temp.e2e_call(p_user text, p_workspace text, p_sql text, p_status jsonb)
returns jsonb
language plpgsql
as $fn$
declare
  v_text text;
  v_message text;
  v_detail text;
  v_state text;
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', (select id from public.employees where username = p_user), 'role', 'authenticated')::text, true);
  perform set_config('request.headers', jsonb_build_object('x-workspace', p_workspace)::text, true);
  set local role authenticated;
  execute p_sql into v_text;
  raise exception using errcode = 'E2E00', message = coalesce(v_text, '');
exception when others then
  get stacked diagnostics v_message = message_text, v_detail = pg_exception_detail, v_state = returned_sqlstate;

  if v_state = 'E2E00' then
    return jsonb_build_object('status', 200, 'body', case when v_message = '' then null else v_message::jsonb end);
  end if;

  if v_state = 'PGRST' then
    return jsonb_build_object('status', (v_detail::jsonb ->> 'status')::integer, 'body', v_message::jsonb);
  end if;

  return jsonb_build_object(
    'status', coalesce((p_status ->> v_state)::integer, 500),
    'body', jsonb_build_object('code', v_state, 'message', v_message, 'details', v_detail, 'hint', null)
  );
end;
$fn$;
`;

function quote(value: string, tag = SQL_TAG) {
  if (value.includes(tag)) {
    throw new Error(`value contains ${tag}`);
  }

  return `${tag}${value}${tag}`;
}

function toLiteral(value: unknown) {
  if (value == null) {
    return "null";
  }

  return quote(typeof value === "string" ? value : JSON.stringify(value), ARG_TAG);
}

function toCall({ fn, args }: TWriteCapture) {
  const named = Object.entries(args).map(([name, value]) => `${name} => ${toLiteral(value)}`);

  return `select api.${fn}(${named.join(", ")})::text`;
}

function toQuery(writes: TWriteCapture[]) {
  const status = quote(JSON.stringify(SQLSTATE_STATUS));

  const calls = writes.map(
    (write) =>
      `(${quote(write.fixture)}, pg_temp.e2e_call(${quote(write.user)}, ${quote(write.workspace ?? E2E_USERS[write.user])}, ${quote(toCall(write))}, ${status}::jsonb))`
  );

  return `${PRELUDE}select jsonb_object_agg(k, v) as fixtures from (values\n  ${calls.join(",\n  ")}\n) as t(k, v);\nrollback;\n`;
}

async function loadWrites() {
  const files = globSync("src/tests/e2e/**/writes.ts", { exclude: ["src/tests/e2e/support/**"] }).sort();
  const modules: { WRITES: TWriteCapture[] }[] = await Promise.all(files.map((file) => import(pathToFileURL(resolve(file)).href)));

  return modules.flatMap(({ WRITES }) => WRITES);
}

function pickWrites(writes: TWriteCapture[]) {
  const index = argv.indexOf("--only");

  if (argv.includes("--help")) {
    stdout.write(USAGE);
    exit(0);
  }

  if (index === -1) {
    return writes;
  }

  const names = new Set((argv[index + 1] ?? "").split(","));

  return writes.filter(({ fixture }) => names.has(fixture));
}

function readFixtures(output: string): Record<string, { status: number; body: unknown }> {
  const payload = JSON.parse(output);
  const [row] = Array.isArray(payload) ? payload : payload.rows;
  const fixtures = row?.fixtures;

  return typeof fixtures === "string" ? JSON.parse(fixtures) : fixtures;
}

async function main() {
  const writes = pickWrites(await loadWrites());

  if (writes.length === 0) {
    stderr.write("capture-writes: nothing to capture\n");
    exit(2);
  }

  const dir = mkdtempSync(join(tmpdir(), "wrs-e2e-"));
  const file = join(dir, "capture.sql");

  try {
    writeFileSync(file, toQuery(writes));

    const output = execFileSync("npx", ["--no-install", "supabase", "db", "query", "--linked", "--workdir", "..", "-f", file, "-o", "json"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "inherit"],
    });
    const fixtures = readFixtures(output);

    for (const { fixture } of writes) {
      const captured = fixtures[fixture];

      if (captured == null) {
        throw new Error(`no result for ${fixture}`);
      }

      writeFixture(FIXTURES_DIR, fixture, { status: captured.status, body: scrubRpc(captured.body) });
      stdout.write(`${captured.status} ${fixture}\n`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

await main();
