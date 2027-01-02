import { randomUUID } from "node:crypto";
import { toDatabaseUrl } from "../../../db/local/toDatabaseUrl.ts";
import { ownDatabaseUrls } from "./ownDatabaseUrls.ts";

export const toOwnDatabaseUrl = (url: string) => {
  const ownUrl = toDatabaseUrl({ url, database: `test_${randomUUID().replaceAll("-", "")}` });
  ownDatabaseUrls.add(ownUrl);

  return ownUrl;
};
