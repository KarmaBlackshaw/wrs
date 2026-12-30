import { afterEach, describe, expect, test, vi } from "vitest";
import { resolveLocalDatabase } from "../../../../db/local/resolveLocalDatabase.ts";

const PASSWORD = "hunter2";

const NOT_AN_ADDRESS = "Refused: this is not a database address.";

const NO_DATABASE = "Refused: the address names no database.";

const problemOf = (url: string) => {
  try {
    resolveLocalDatabase(url);
  } catch (error) {
    return error instanceof Error ? error : undefined;
  }

  return undefined;
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("resolveLocalDatabase", () => {
  test.each([
    { url: `postgres://postgres:${PASSWORD}@127.0.0.1:55432/wrs`, host: "127.0.0.1" },
    { url: `postgres://postgres:${PASSWORD}@localhost:55432/wrs`, host: "localhost" },
    { url: `postgres://postgres:${PASSWORD}@[::1]:55432/wrs`, host: "::1" },
    { url: `postgres://postgres:${PASSWORD}@localhost:55432/wrs?host=/var/run/postgresql`, host: "/var/run/postgresql" },
  ])("accepts host $host", ({ url, host }) => {
    expect(resolveLocalDatabase(url)).toEqual({ host, port: 55432, user: "postgres", password: PASSWORD, database: "wrs" });
  });

  test.each([
    { name: "a ?host= override", url: `postgres://a:${PASSWORD}@127.0.0.1/wrs?host=db.x.co`, host: "db.x.co" },
    { name: "a host list", url: `postgres://a:${PASSWORD}@127.0.0.1/wrs?host=127.0.0.1,db.x.co`, host: "127.0.0.1,db.x.co" },
    { name: "a remote name", url: `postgres://a:${PASSWORD}@db.x.co:5432/wrs`, host: "db.x.co" },
  ])("refuses $name", ({ url, host }) => {
    const problem = problemOf(url);

    expect(problem?.message).toBe(`Refused: database "wrs" on host "${host}" is not local.`);
    expect(problem?.message).not.toContain(PASSWORD);
    expect(problem?.cause).toBeUndefined();
  });

  test("refuses a remote PGHOST behind an empty URL host", () => {
    vi.stubEnv("PGHOST", "db.remote.co");

    expect(problemOf("postgres:///wrs")?.message).toBe('Refused: database "wrs" on host "db.remote.co" is not local.');
  });

  test.each(["postgres", "template0", "template1", "%70ostgres"])("refuses the system database %s", (database) => {
    const problem = problemOf(`postgres://a:${PASSWORD}@127.0.0.1/${database}`);

    expect(problem?.message).toMatch(/is a system database\.$/);
    expect(problem?.message).not.toContain(PASSWORD);
  });

  test.each([`postgres://a:${PASSWORD}@127.0.0.1`, `postgres://a:${PASSWORD}@127.0.0.1/`, `postgres://127.0.0.1:5432`, "postgres://localhost?database=wrs"])(
    "refuses %s, which names no database",
    (url) => {
      vi.stubEnv("PGDATABASE", "wrs");

      expect(problemOf(url)?.message).toBe(NO_DATABASE);
    }
  );

  test.each([
    { name: "plain text", url: `garbage ${PASSWORD}` },
    { name: "a socket path with no database", url: "socket:/var/run/postgresql" },
    { name: "a protocol that is not Postgres", url: `http://a:${PASSWORD}@127.0.0.1/wrs` },
    { name: "credentials with no host", url: `postgres://a:${PASSWORD}@/wrs` },
    { name: "a bad port", url: `postgres://a:${PASSWORD}@127.0.0.1:port/wrs` },
    { name: "a certificate file that is missing", url: `postgres://a:${PASSWORD}@127.0.0.1/wrs?sslrootcert=/nope` },
  ])("refuses $name without printing it", ({ url }) => {
    const problem = problemOf(url);

    expect(problem?.message).toBe(NOT_AN_ADDRESS);
    expect(problem?.cause).toBeUndefined();
    expect(problem).not.toHaveProperty("input");
  });
});
