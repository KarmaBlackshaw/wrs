import { describe, expect, test } from "vitest";
import { ENV_PROBLEM_HEADING } from "../../constants/env.ts";
import { readEnv } from "../../env.ts";

const DATABASE_URL = "postgres://user:password@127.0.0.1:5432/wrs";

const FILES_DIR = "/srv/wrs/files";

const DEFAULTS = { env: { HOST: "127.0.0.1", PORT: 3000, DATABASE_URL, FILES_DIR } };

const HEADING = ENV_PROBLEM_HEADING;

const HOST_LINE = "  HOST: must be an IP address, such as 127.0.0.1";

const PORT_LINE = "  PORT: must be a whole number from 1 to 65535";

const DATABASE_URL_LINE = "  DATABASE_URL: must be a postgres:// address, such as postgres://user:password@127.0.0.1:5432/wrs";

const PORT_PROBLEM = `${HEADING}\n${PORT_LINE}`;

const FILES_DIR_LINE = "  FILES_DIR: must be the full path of an existing folder, such as C:\\wrs\\files";

const DATABASE_URL_PROBLEM = `${HEADING}\n${DATABASE_URL_LINE}`;

const FILES_DIR_PROBLEM = `${HEADING}\n${FILES_DIR_LINE}`;

describe("readEnv", () => {
  test("uses the defaults", () => {
    expect(readEnv({ DATABASE_URL, FILES_DIR })).toEqual(DEFAULTS);
  });

  test.each(["", "   ", "\t\n"])("treats %j as unset", (blank) => {
    expect(readEnv({ HOST: blank, PORT: blank, DATABASE_URL, FILES_DIR })).toEqual(DEFAULTS);
  });

  test("reads the given values", () => {
    expect(readEnv({ HOST: "0.0.0.0", PORT: "8080", DATABASE_URL, FILES_DIR })).toEqual({
      env: { HOST: "0.0.0.0", PORT: 8080, DATABASE_URL, FILES_DIR },
    });
  });

  test.each(["0.0.0.0", "::1"])("accepts HOST=%s", (host) => {
    expect(readEnv({ HOST: host, DATABASE_URL, FILES_DIR })).toEqual({ env: { HOST: host, PORT: 3000, DATABASE_URL, FILES_DIR } });
  });

  test.each(["localhost", "station.local"])("refuses HOST=%s", (host) => {
    expect(readEnv({ HOST: host, DATABASE_URL, FILES_DIR })).toEqual({ problem: `${HEADING}\n${HOST_LINE}` });
  });

  test("gives one line for each bad variable", () => {
    expect(readEnv({ HOST: "localhost", PORT: "abc" })).toEqual({
      problem: `${HEADING}\n${HOST_LINE}\n${PORT_LINE}\n${DATABASE_URL_LINE}\n${FILES_DIR_LINE}`,
    });
  });

  test.each(["abc", "0", "70000", "30.5"])("refuses PORT=%s", (port) => {
    expect(readEnv({ PORT: port, DATABASE_URL, FILES_DIR })).toEqual({ problem: PORT_PROBLEM });
  });

  test("keeps the value out of the message", () => {
    const { problem } = readEnv({ PORT: "hunter2", DATABASE_URL, FILES_DIR });

    expect(problem).toBe(PORT_PROBLEM);
    expect(problem).not.toContain("hunter2");
  });

  test("refuses a missing DATABASE_URL", () => {
    expect(readEnv({ FILES_DIR })).toEqual({ problem: DATABASE_URL_PROBLEM });
  });

  test.each(["", "   ", "\t\n"])("gives a blank DATABASE_URL %j the same line", (blank) => {
    expect(readEnv({ DATABASE_URL: blank, FILES_DIR })).toEqual({ problem: DATABASE_URL_PROBLEM });
  });

  test.each([
    { name: "a bad protocol", url: "mysql://user:hunter2@127.0.0.1:5432/wrs" },
    { name: "no host", url: "postgres:///wrs" },
    { name: "no database name", url: "postgres://user:hunter2@127.0.0.1:5432" },
    { name: "an empty database name", url: "postgres://user:hunter2@127.0.0.1:5432/" },
    { name: "text that is not a URL", url: "hunter2" },
  ])("refuses a DATABASE_URL with $name without printing it", ({ url }) => {
    const { problem } = readEnv({ DATABASE_URL: url, FILES_DIR });

    expect(problem).toBe(DATABASE_URL_PROBLEM);
    expect(problem).not.toContain("hunter2");
    expect(problem).not.toContain(url);
  });

  test.each(["postgresql://127.0.0.1/wrs", "postgres://localhost/wrs?host=/var/run/postgresql"])("accepts DATABASE_URL=%s", (url) => {
    expect(readEnv({ DATABASE_URL: url, FILES_DIR })).toEqual({ env: { HOST: "127.0.0.1", PORT: 3000, DATABASE_URL: url, FILES_DIR } });
  });

  test("refuses a missing FILES_DIR", () => {
    expect(readEnv({ DATABASE_URL })).toEqual({ problem: FILES_DIR_PROBLEM });
  });

  test.each(["", "   ", "\t\n"])("gives a blank FILES_DIR %j the same line", (blank) => {
    expect(readEnv({ DATABASE_URL, FILES_DIR: blank })).toEqual({ problem: FILES_DIR_PROBLEM });
  });

  test.each(["files", "./files"])("refuses the relative FILES_DIR %s", (path) => {
    expect(readEnv({ DATABASE_URL, FILES_DIR: path })).toEqual({ problem: FILES_DIR_PROBLEM });
  });

  test("accepts an absolute FILES_DIR and returns it unchanged", () => {
    const { env } = readEnv({ DATABASE_URL, FILES_DIR: "/data/wrs files" });

    expect(env?.FILES_DIR).toBe("/data/wrs files");
  });

  test("keeps the FILES_DIR value out of the message", () => {
    const { problem } = readEnv({ DATABASE_URL, FILES_DIR: "hunter2/files" });

    expect(problem).toBe(FILES_DIR_PROBLEM);
    expect(problem).not.toContain("hunter2");
  });
});
