import { rpcContract, type TPortedRpcName } from "@wrs/contract/rpc/index";
import { FILE_ACCESS } from "../constants/file.ts";
import { createFile } from "../domain/file/createFile.ts";
import { defineObjectArgRpc } from "./defineObjectArgRpc.ts";
import type { TRpcEntry } from "./defineRpc.ts";

export const fileRpc = {
  create_file: defineObjectArgRpc(rpcContract.create_file, { objectArg: "body", access: FILE_ACCESS, handle: createFile }),
} satisfies Partial<Record<TPortedRpcName, TRpcEntry>>;
