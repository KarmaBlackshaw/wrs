import { describe, expect, test } from "vitest";
import { readEnv } from "../../env.ts";

const DEFAULTS = { env: { HOST: "127.0.0.1", PORT: 3000 } };

const HEADING = "The server did not start. Fix these environment variables:";

const HOST_LINE = "  HOST: must be an IP address, such as 127.0.0.1";

const PORT_LINE = "  PORT: must be a whole number from 1 to 65535";

const PORT_PROBLEM = `${HEADING}\n${PORT_LINE}`;

describe("readEnv", () => {
  test("uses the defaults", () => {
    expect(readEnv({})).toEqual(DEFAULTS);
  });

  test.each(["", "   ", "\t\n"])("treats %j as unset", (blank) => {
    expect(readEnv({ HOST: blank, PORT: blank })).toEqual(DEFAULTS);
  });

  test("reads the given values", () => {
    expect(readEnv({ HOST: "0.0.0.0", PORT: "8080" })).toEqual({ env: { HOST: "0.0.0.0", PORT: 8080 } });
  });

  test.each(["0.0.0.0", "::1"])("accepts HOST=%s", (host) => {
    expect(readEnv({ HOST: host })).toEqual({ env: { HOST: host, PORT: 3000 } });
  });

  test.each(["localhost", "station.local"])("refuses HOST=%s", (host) => {
    expect(readEnv({ HOST: host })).toEqual({ problem: `${HEADING}\n${HOST_LINE}` });
  });

  test("gives one line for each bad variable", () => {
    expect(readEnv({ HOST: "localhost", PORT: "abc" })).toEqual({ problem: `${HEADING}\n${HOST_LINE}\n${PORT_LINE}` });
  });

  test.each(["abc", "0", "70000", "30.5"])("refuses PORT=%s", (port) => {
    expect(readEnv({ PORT: port })).toEqual({ problem: PORT_PROBLEM });
  });

  test("keeps the value out of the message", () => {
    const { problem } = readEnv({ PORT: "hunter2" });

    expect(problem).toBe(PORT_PROBLEM);
    expect(problem).not.toContain("hunter2");
  });
});
