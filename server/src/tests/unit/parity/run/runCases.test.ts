import { afterEach, expect, test, vi } from "vitest";
import { runCases } from "../../../parity/run/runCases.ts";

const options = { serverUrl: "", templates: { oracle: "", node: "" }, cases: [], states: new Map(), target: new Map(), casesByFunction: {} };

afterEach(() => {
  vi.unstubAllEnvs();
});

test("stops when the process is not in UTC", async () => {
  vi.stubEnv("TZ", "Asia/Manila");

  await expect(runCases(options)).rejects.toThrow("it is Asia/Manila and must be UTC");
});

test("runs in UTC", async () => {
  vi.stubEnv("TZ", "UTC");
  const runs = await runCases(options);

  expect(runs).toEqual([]);
});
