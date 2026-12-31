import { compareSync, getRounds, hashSync } from "bcryptjs";
import { PASSWORD_COST } from "../../../constants/auth.ts";

const DUMMY_HASH = hashSync("", PASSWORD_COST);

const isHashMatch = (password: string, storedHash: string) => {
  try {
    return compareSync(password, storedHash);
  } catch {
    return false;
  }
};

export const checkPasswordTask = ({ password, hash: storedHash }: { password: string; hash: string | undefined }) => {
  if (storedHash != null) {
    if (isHashMatch(password, storedHash)) {
      return true;
    }

    if (getRounds(storedHash) >= PASSWORD_COST) {
      return false;
    }
  }

  compareSync(password, DUMMY_HASH);

  return false;
};
