import { expect, it } from "vitest";
import { rpcRegistry } from "../../../rpc/index.ts";

it.each(["quote_walk_in_sale", "create_walk_in_sale", "quote_container_return", "commit_container_return"] as const)(
  "%s allows exactly the permission of the old gate",
  (fn) => {
    expect(rpcRegistry[fn].access).toEqual({ kind: "anyOf", permissions: ["sales.counter"] });
  }
);
