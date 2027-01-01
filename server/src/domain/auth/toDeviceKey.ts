import ipaddr from "ipaddr.js";

export const toDeviceKey = (address: string) => {
  if (!ipaddr.isValid(address)) {
    return address;
  }

  const parsed = ipaddr.process(address);

  if (parsed instanceof ipaddr.IPv6) {
    const network = parsed.parts.slice(0, 4).map((part) => part.toString(16));

    return `${network.join(":")}::/64`;
  }

  return parsed.toString();
};
