import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { removeFile } from "../../../../domain/file/removeFile.ts";
import { toFilePath } from "../../../../domain/file/toFilePath.ts";
import { makeTempDir } from "../../../unit/support/makeTempDir.ts";
import { BUILTIN_ROLE_IDS } from "../../support/builtinRoleIds.ts";
import { insertFile } from "../../support/insertFile.ts";
import { insertFileObject } from "../../support/insertFileObject.ts";
import { keepRolePermissions } from "../../support/keepRolePermissions.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { resetRolePermissions } from "../../support/resetRolePermissions.ts";
import { setActive } from "../../support/setActive.ts";
import { toPermissionsWithout } from "../../support/toPermissionsWithout.ts";

const toId = (slot: number) => `7a1e0c52-0b0d-4c1e-9d3a-5f${String(slot).padStart(10, "0")}`;

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;
let cashierId: string;
let riderId: string;
let washerId: string;
let inactiveId: string;

const remove = ({ employeeId, id }: { employeeId: string; id: string }) => removeFile({ db: seeded.db, employeeId, id });

const hasObject = async (id: string) => {
  const row = await seeded.db.selectFrom("file_objects").select("id").where("id", "=", id).executeTakeFirst();

  return row !== undefined;
};

beforeAll(async () => {
  seeded = await openSeededDb();
  ownerId = await readEmployeeId({ db: seeded.db, username: "owner" });
  cashierId = await readEmployeeId({ db: seeded.db, username: "cashier" });
  riderId = await readEmployeeId({ db: seeded.db, username: "rider1" });
  washerId = await readEmployeeId({ db: seeded.db, username: "washer" });
  inactiveId = await readEmployeeId({ db: seeded.db, username: "rider2" });
});

afterAll(async () => {
  await seeded.db.destroy();
});

describe("removeFile", () => {
  test("a caller without receipts.manage gets roleForbidden even for an unknown id", async () => {
    const removing = remove({ employeeId: cashierId, id: toId(400) });

    await expect(removing).rejects.toMatchObject({ statusCode: 403, body: { code: "auth.role_forbidden", message: "Your role can't do this." } });
  });

  test("a caller with every permission except receipts.manage gets 403 and the row stays", async () => {
    const id = toId(406);
    const roleId = BUILTIN_ROLE_IDS.washer;
    await insertFileObject({ db: seeded.db, id, uploadedBy: riderId });
    await keepRolePermissions({ db: seeded.db, roleId });
    await resetRolePermissions({ db: seeded.db, roleId, permissions: toPermissionsWithout("receipts.manage") });

    const removing = remove({ employeeId: washerId, id });

    await expect(removing).rejects.toMatchObject({ statusCode: 403 });

    const isPresent = await hasObject(id);

    expect(isPresent).toBe(true);
  });

  test("an unregistered file loses its row", async () => {
    const id = toId(401);
    await insertFileObject({ db: seeded.db, id, uploadedBy: riderId });

    await remove({ employeeId: ownerId, id });

    const isPresent = await hasObject(id);

    expect(isPresent).toBe(false);
  });

  test("a registered file keeps its row and nothing is thrown", async () => {
    const id = toId(402);
    await insertFileObject({ db: seeded.db, id, uploadedBy: riderId });
    await insertFile({ db: seeded.db, id, uploadedBy: riderId });

    await expect(remove({ employeeId: ownerId, id })).resolves.toBeUndefined();

    const isPresent = await hasObject(id);

    expect(isPresent).toBe(true);
  });

  test("an unknown id resolves", async () => {
    await expect(remove({ employeeId: ownerId, id: toId(403) })).resolves.toBeUndefined();
  });

  test("the file on disk is not touched", async () => {
    const [filesDir, id, bytes] = [await makeTempDir(), toId(404), Buffer.from("kept bytes")];
    const path = toFilePath(filesDir, id);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, bytes);
    await insertFileObject({ db: seeded.db, id, uploadedBy: riderId, size: bytes.length });

    await remove({ employeeId: ownerId, id });

    const after = await readFile(path);

    expect(after.equals(bytes)).toBe(true);
  });

  test("an inactive employee gets statusCode 401", async () => {
    await setActive({ db: seeded.db, employeeId: inactiveId, isActive: false });

    const removing = remove({ employeeId: inactiveId, id: toId(405) });

    await expect(removing).rejects.toMatchObject({ statusCode: 401 });

    await setActive({ db: seeded.db, employeeId: inactiveId, isActive: true });
  });
});
