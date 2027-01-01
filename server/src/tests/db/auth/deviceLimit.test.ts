import { describe, expect, inject, onTestFinished, test } from "vitest";
import { buildApp } from "../../../app.ts";
import { DEVICE_ATTEMPTS } from "../../../constants/auth.ts";
import { createPool } from "../../../db/createPool.ts";
import { UNUSED_FILES_DIR } from "../../unit/support/unusedFilesDir.ts";

type TGuessOptions = { app: ReturnType<typeof buildApp>; remoteAddress: string; forwardedFor: string; username: string };

const PROXY_ADDRESS = "127.0.0.1";

const DEVICE_ADDRESS = "192.168.1.20";

const HANG_TIMEOUT_MS = 300_000;

const ALL_REFUSED = Array.from({ length: DEVICE_ATTEMPTS }, () => 401);

const startApp = () => {
  const app = buildApp({ pool: createPool(inject("nodeUrl")), filesDir: UNUSED_FILES_DIR });
  onTestFinished(() => app.close());

  return app;
};

const guess = ({ app, remoteAddress, forwardedFor, username }: TGuessOptions) =>
  app.inject({
    method: "POST",
    url: "/api/auth/login",
    remoteAddress,
    headers: { "x-forwarded-for": forwardedFor },
    payload: { username, password: "wrong" },
  });

const useUpLimit = async ({
  app,
  remoteAddress,
  toForwardedFor,
}: Pick<TGuessOptions, "app" | "remoteAddress"> & { toForwardedFor: (index: number) => string }) => {
  const statusCodes: number[] = [];

  for (let index = 0; index < DEVICE_ATTEMPTS; index += 1) {
    const { statusCode } = await guess({ app, remoteAddress, forwardedFor: toForwardedFor(index), username: `nobody-${index}` });
    statusCodes.push(statusCode);
  }

  return statusCodes;
};

describe("the login limit of a device", { timeout: HANG_TIMEOUT_MS }, () => {
  test("counts each address that the proxy on loopback forwards", async () => {
    const app = startApp();

    const used = await useUpLimit({ app, remoteAddress: PROXY_ADDRESS, toForwardedFor: () => "203.0.113.1" });
    const same = await guess({ app, remoteAddress: PROXY_ADDRESS, forwardedFor: "203.0.113.1", username: "one-more" });
    const other = await guess({ app, remoteAddress: PROXY_ADDRESS, forwardedFor: "203.0.113.2", username: "other-device" });

    expect(used).toEqual(ALL_REFUSED);
    expect(same.statusCode).toBe(429);
    expect(same.json()).toEqual({ code: "internal", message: "Too many attempts. Wait a moment." });
    expect(other.statusCode).toBe(401);
  });

  test("ignores a forwarding header from any other address", async () => {
    const app = startApp();

    const used = await useUpLimit({ app, remoteAddress: DEVICE_ADDRESS, toForwardedFor: (index) => `198.51.100.${index}` });
    const next = await guess({ app, remoteAddress: DEVICE_ADDRESS, forwardedFor: "198.51.100.200", username: "one-more" });

    expect(used).toEqual(ALL_REFUSED);
    expect(next.statusCode).toBe(429);
  });

  test("counts the address the proxy saw, not one the caller wrote before it", async () => {
    const app = startApp();

    const used = await useUpLimit({ app, remoteAddress: PROXY_ADDRESS, toForwardedFor: (index) => `198.51.100.${index}, 203.0.113.9` });
    const next = await guess({ app, remoteAddress: PROXY_ADDRESS, forwardedFor: "203.0.113.9", username: "one-more" });

    expect(used).toEqual(ALL_REFUSED);
    expect(next.statusCode).toBe(429);
  });
});
