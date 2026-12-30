import { describe, expect, test } from "vitest";
import { readEnv } from "../../env.ts";

const DATABASE_URL = "postgres://user:password@127.0.0.1:5432/wrs";

const DEFAULTS = { env: { HOST: "127.0.0.1", PORT: 3000, DATABASE_URL } };

const HEADING = "The server did not start. Fix these environment variables:";

const HOST_LINE = "  HOST: must be an IP address, such as 127.0.0.1";

const PORT_LINE = "  PORT: must be a whole number from 1 to 65535";

const DATABASE_URL_LINE = "  DATABASE_URL: must be a postgres:// address, such as postgres://user:password@127.0.0.1:5432/wrs";

const PORT_PROBLEM = `${HEADING}\n${PORT_LINE}`;

const DATABASE_URL_PROBLEM = `${HEADING}\n${DATABASE_URL_LINE}`;

describe("readEnv", () => {
  test("uses the defaults", () => {
    expect(readEnv({ DATABASE_URL })).toEqual(DEFAULTS);
  });

  test.each(["", "   ", "\t\n"])("treats %j as unset", (blank) => {
    expect(readEnv({ HOST: blank, PORT: blank, DATABASE_URL })).toEqual(DEFAULTS);
  });

  test("reads the given values", () => {
    expect(readEnv({ HOST: "0.0.0.0", PORT: "8080", DATABASE_URL })).toEqual({ env: { HOST: "0.0.0.0", PORT: 8080, DATABASE_URL } });
  });

  test.each(["0.0.0.0", "::1"])("accepts HOST=%s", (host) => {
    expect(readEnv({ HOST: host, DATABASE_URL })).toEqual({ env: { HOST: host, PORT: 3000, DATABASE_URL } });
  });

  test.each(["localhost", "station.local"])("refuses HOST=%s", (host) => {
    expect(readEnv({ HOST: host, DATABASE_URL })).toEqual({ problem: `${HEADING}\n${HOST_LINE}` });
  });

  test("gives one line for each bad variable", () => {
    expect(readEnv({ HOST: "localhost", PORT: "abc" })).toEqual({ problem: `${HEADING}\n${HOST_LINE}\n${PORT_LINE}\n${DATABASE_URL_LINE}` });
  });

  test.each(["abc", "0", "70000", "30.5"])("refuses PORT=%s", (port) => {
    expect(readEnv({ PORT: port, DATABASE_URL })).toEqual({ problem: PORT_PROBLEM });
  });

  test("keeps the value out of the message", () => {
    const { problem } = readEnv({ PORT: "hunter2", DATABASE_URL });

    expect(problem).toBe(PORT_PROBLEM);
    expect(problem).not.toContain("hunter2");
  });

  test("refuses a missing DATABASE_URL", () => {
    expect(readEnv({})).toEqual({ problem: DATABASE_URL_PROBLEM });
  });

  test.each(["", "   ", "\t\n"])("gives a blank DATABASE_URL %j the same line", (blank) => {
    expect(readEnv({ DATABASE_URL: blank })).toEqual({ problem: DATABASE_URL_PROBLEM });
  });

  test.each([
    { name: "a bad protocol", url: "mysql://user:hunter2@127.0.0.1:5432/wrs" },
    { name: "no host", url: "postgres:///wrs" },
    { name: "no database name", url: "postgres://user:hunter2@127.0.0.1:5432" },
    { name: "an empty database name", url: "postgres://user:hunter2@127.0.0.1:5432/" },
    { name: "text that is not a URL", url: "hunter2" },
  ])("refuses a DATABASE_URL with $name without printing it", ({ url }) => {
    const { problem } = readEnv({ DATABASE_URL: url });

    expect(problem).toBe(DATABASE_URL_PROBLEM);
    expect(problem).not.toContain("hunter2");
    expect(problem).not.toContain(url);
  });

  test.each(["postgresql://127.0.0.1/wrs", "postgres://localhost/wrs?host=/var/run/postgresql"])("accepts DATABASE_URL=%s", (url) => {
    expect(readEnv({ DATABASE_URL: url })).toEqual({ env: { HOST: "127.0.0.1", PORT: 3000, DATABASE_URL: url } });
  });
});
