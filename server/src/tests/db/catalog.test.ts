import { afterAll, beforeAll, describe, expect, inject, test } from "vitest";
import { buildDatabase } from "../../db/local/buildDatabase.ts";
import { ALLOWED_DIFFERENCES } from "./catalog/allowedDifferences.ts";
import { diffCatalog } from "./catalog/diffCatalog.ts";
import { PLANTED_DIFFERENCES } from "./catalog/plantedDifferences.ts";
import { readCatalog } from "./catalog/readCatalog.ts";
import { openDb } from "./support/openDb.ts";
import { readAfterPlanting } from "./support/readAfterPlanting.ts";
import { toOwnDatabaseUrl } from "./support/toOwnDatabaseUrl.ts";

const oracle = openDb(inject("oracleUrl"));
const node = openDb(inject("nodeUrl"));
const ownUrl = toOwnDatabaseUrl(inject("nodeUrl"));
const own = openDb(ownUrl);

beforeAll(() => buildDatabase(ownUrl));

afterAll(async () => {
  await oracle.destroy();
  await node.destroy();
  await own.destroy();
});

describe("catalog", () => {
  test("compares the whole oracle schema", async () => {
    const lines = await readCatalog(oracle);
    const countOf = (kind: RegExp) => lines.filter((line) => kind.test(line)).length;

    expect(countOf(/^table /)).toBe(61);
    expect(countOf(/^index /)).toBe(235);
    expect(countOf(/^trigger (?!function )/)).toBe(44);
    expect(countOf(/^enum /)).toBe(29);
  });

  test("differs between the oracle and the migrated database by the allowed lines only", async () => {
    const oracleLines = await readCatalog(oracle);
    const nodeLines = await readCatalog(node);

    const differences = diffCatalog({ oracle: oracleLines, node: nodeLines });

    expect(ALLOWED_DIFFERENCES).toHaveLength(86);
    expect(differences).toEqual(ALLOWED_DIFFERENCES.toSorted());
  });

  test.for(PLANTED_DIFFERENCES)("reports $fault", async ({ statement, line }, { expect }) => {
    const oracleLines = await readCatalog(oracle);

    const plantedLines = await readAfterPlanting({ db: own, statement, read: readCatalog });

    const unexpected = diffCatalog({ oracle: oracleLines, node: plantedLines }).filter((difference) => !ALLOWED_DIFFERENCES.includes(difference));
    expect(unexpected).toContain(line);
  });
});
