import { describe, expect, test } from "vitest";
import { toDeviceKey } from "../../../../domain/auth/toDeviceKey.ts";

describe("toDeviceKey", () => {
  test("keeps an IPv4 address whole", () => {
    const key = toDeviceKey("192.168.1.20");

    expect(key).toBe("192.168.1.20");
  });

  test("reads a mapped IPv4 address as IPv4", () => {
    const key = toDeviceKey("::ffff:192.168.1.20");

    expect(key).toBe("192.168.1.20");
  });

  test("gives two addresses of one /64 network one key", () => {
    const first = toDeviceKey("2001:db8:1:2::1");
    const second = toDeviceKey("2001:0DB8:0001:0002:ffff:ffff:ffff:ffff");

    expect(first).toBe("2001:db8:1:2::/64");
    expect(second).toBe(first);
  });

  test("keeps two /64 networks apart", () => {
    const first = toDeviceKey("2001:db8:1:2::1");
    const second = toDeviceKey("2001:db8:1:3::1");

    expect(second).not.toBe(first);
  });

  test("drops the zone of an IPv6 address", () => {
    const key = toDeviceKey("fe80::1%eth0");

    expect(key).toBe("fe80:0:0:0::/64");
  });

  test.each(["device1", ""])("keeps the text %j that is not an address", (address) => {
    const key = toDeviceKey(address);

    expect(key).toBe(address);
  });
});
