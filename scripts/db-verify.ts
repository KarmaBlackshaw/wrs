import { execFileSync, spawnSync } from "node:child_process";
import { globSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { argv, exit, stderr, stdout } from "node:process";

type TListFlag = "apply" | "seed" | "test";

type TArgs = Record<TListFlag, string[]> & { name?: string; isHelp: boolean };

type TSource = { path: string; sql: string };

const USAGE = `Usage: node scripts/db-verify.ts [--apply <path|glob>...] [--seed <path|glob>...] [--test <path|glob>...] [--name <label>]

Runs each --test file in its own transaction on the linked project (supabase test db --linked):
prelude, supabase/tests/helpers/*.sql, --apply files (sorted by file name), --seed files, the test, rollback.
Without --test, one apply+seed run. Quote globs so the shell does not expand them.

Exit codes: 0 pass, 1 failure, 2 refused before sending.
`;

const VERIFY_DIR = "supabase/.temp/verify";
const HELPERS_GLOB = "supabase/tests/helpers/*.sql";

const PRELUDE = `begin;
set local role postgres;
set local search_path = "$user", public, extensions;
set local lock_timeout = '300s';
set local statement_timeout = '600s';
`;

const NO_TEST_BODY = `select plan(1);
select pass('apply and seed ran');
select * from finish();
`;

const LIST_FLAGS = new Map<string, TListFlag>([
  ["--apply", "apply"],
  ["--seed", "seed"],
  ["--test", "test"],
]);

const FORBIDDEN = [
  /\bcommit\b/i,
  /\btruncate\b/i,
  /\bdrop\s+(table|schema|database|extension)\b/i,
  /\balter\s+(database|role|system)\b/i,
];
const DELETE_STATEMENT = /\bdelete\s+from\b[^;]*/gi;
const FAILURE_OUTPUT = /\bnot ok\b|Looks like you failed|\bERROR:/;

function refuse(message: string): never {
  stderr.write(`db-verify: ${message}\n`);
  exit(2);
}

function parseArgs(args: string[]): TArgs {
  const parsed: TArgs = { apply: [], seed: [], test: [], isHelp: false };
  const queue = [...args];
  let current: TListFlag | undefined;

  for (let arg = queue.shift(); arg != null; arg = queue.shift()) {
    const flag = LIST_FLAGS.get(arg);

    if (arg === "--help") {
      parsed.isHelp = true;
    } else if (flag != null) {
      current = flag;
    } else if (arg === "--name") {
      const name = queue.shift();

      if (name == null || name.startsWith("--")) {
        refuse(`--name needs a label\n\n${USAGE}`);
      }

      parsed.name = name;
      current = undefined;
    } else if (current != null && !arg.startsWith("--")) {
      parsed[current].push(arg);
    } else {
      refuse(`unexpected argument "${arg}"\n\n${USAGE}`);
    }
  }

  return parsed;
}

function expand(patterns: string[]): string[] {
  return patterns.flatMap((pattern) => {
    const matches = globSync(pattern).sort();

    if (matches.length === 0) {
      refuse(`no file matches "${pattern}"`);
    }

    return matches;
  });
}

function load(paths: string[]): TSource[] {
  return paths.map((path) => ({ path, sql: readFileSync(path, "utf8") }));
}

function findViolations({ path, sql }: TSource): string[] {
  const forbidden = FORBIDDEN.flatMap((pattern) => {
    const match = sql.match(pattern);

    return match == null ? [] : [`${path}: forbidden "${match[0]}"`];
  });

  const unboundedDeletes = [...sql.matchAll(DELETE_STATEMENT)]
    .filter((match) => !/\bwhere\b/i.test(match[0]))
    .map((match) => `${path}: "${match[0].trim()}" has no where`);

  return [...forbidden, ...unboundedDeletes];
}

function toVersions(payload: unknown): Set<string> {
  const rows: unknown[] = Array.isArray(payload)
    ? payload
    : typeof payload === "object" &&
        payload != null &&
        "rows" in payload &&
        Array.isArray(payload.rows)
      ? payload.rows
      : refuse("unexpected schema_migrations response");

  const versions = new Set<string>();

  for (const row of rows) {
    if (
      typeof row === "object" &&
      row != null &&
      "version" in row &&
      typeof row.version === "string"
    ) {
      versions.add(row.version);
    }
  }

  return versions;
}

function readPushedVersions(): Set<string> {
  const output = execFileSync(
    "npx",
    [
      "--no-install",
      "supabase",
      "db",
      "query",
      "--linked",
      "select version from supabase_migrations.schema_migrations",
      "-o",
      "json",
    ],
    { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] },
  );
  const payload: unknown = JSON.parse(output);

  return toVersions(payload);
}

function versionOf(path: string): string | undefined {
  return basename(path).match(/^(\d+)_/)?.[1];
}

function toLabel(
  name: string | undefined,
  testPath: string | undefined,
): string {
  const parts = [
    name,
    testPath == null ? undefined : basename(testPath, ".sql"),
  ].filter((part) => part != null);
  const label = parts.length === 0 ? "apply-seed" : parts.join("-");

  return label.replace(/[^\w.-]/g, "-");
}

function run(label: string, body: string): boolean {
  mkdirSync(VERIFY_DIR, { recursive: true });

  const file = join(VERIFY_DIR, `${label}.sql`);

  writeFileSync(file, `${body}rollback;\n`);
  stdout.write(`\n== ${label} (${file})\n`);

  const result = spawnSync(
    "npx",
    ["--no-install", "supabase", "test", "db", "--linked", file],
    { encoding: "utf8" },
  );

  stdout.write(result.stdout ?? "");
  stderr.write(result.stderr ?? "");

  if (result.error != null) {
    stderr.write(`db-verify: ${result.error.message}\n`);
  }

  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;

  return result.status === 0 && !FAILURE_OUTPUT.test(output);
}

const args = parseArgs(argv.slice(2));

if (args.isHelp) {
  stdout.write(USAGE);
  exit(0);
}

const helpers = load(globSync(HELPERS_GLOB).sort());

const applies = load(
  expand(args.apply).sort((left, right) =>
    basename(left).localeCompare(basename(right)),
  ),
);
const seeds = load(expand(args.seed));
const tests = load(expand(args.test));

const violations = [...helpers, ...applies, ...seeds, ...tests].flatMap(
  findViolations,
);

if (violations.length > 0) {
  refuse(`refused, nothing sent:\n${violations.join("\n")}`);
}

if (applies.length > 0) {
  const pushedVersions = readPushedVersions();

  const pushed = applies.filter(({ path }) => {
    const version = versionOf(path);

    return version != null && pushedVersions.has(version);
  });

  if (pushed.length > 0) {
    refuse(
      `refused, already pushed:\n${pushed.map(({ path }) => path).join("\n")}`,
    );
  }
}

const setup = [
  PRELUDE,
  ...[...helpers, ...applies, ...seeds].map(
    ({ path, sql }) => `-- ${path}\n${sql}\n`,
  ),
].join("");

const runs =
  tests.length === 0
    ? [
        {
          label: toLabel(args.name, undefined),
          body: `${setup}${NO_TEST_BODY}`,
        },
      ]
    : tests.map(({ path, sql }) => ({
        label: toLabel(args.name, path),
        body: `${setup}-- ${path}\n${sql}\n`,
      }));

const failedLabels = runs
  .filter(({ label, body }) => !run(label, body))
  .map(({ label }) => label);

if (failedLabels.length > 0) {
  stderr.write(`\ndb-verify: FAIL ${failedLabels.join(", ")}\n`);
  exit(1);
}

stdout.write(`\ndb-verify: PASS ${runs.length} run(s)\n`);
