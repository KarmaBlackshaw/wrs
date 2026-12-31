import type { TCells, TJsonObject, TPasswordMatcher, TRowDiff } from "../types.ts";
import { findPassword } from "./findPassword.ts";
import { listStrings } from "./listStrings.ts";

type TMaskPasswordHashes = { rows: TRowDiff[]; args: TJsonObject; isPasswordMatch: TPasswordMatcher };

const BCRYPT_PATTERN = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;

export const maskPasswordHashes = async ({ rows, args, isPasswordMatch }: TMaskPasswordHashes): Promise<TRowDiff[]> => {
  const candidates = listStrings(args, "args");
  const maskedRows: TRowDiff[] = [];

  for (const row of rows) {
    const after: TCells = { ...row.after };

    for (const [column, cell] of Object.entries(after)) {
      if (cell !== null && BCRYPT_PATTERN.test(cell) && row.before?.[column] !== cell) {
        const token = await findPassword({ cell, candidates, isPasswordMatch });
        after[column] = token;
      }
    }

    maskedRows.push({ ...row, after: row.after && after });
  }

  return maskedRows;
};
