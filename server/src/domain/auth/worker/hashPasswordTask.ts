import { hashSync } from "bcryptjs";
import { PASSWORD_COST } from "../../../constants/auth.ts";

export const hashPasswordTask = ({ password }: { password: string }) => hashSync(password, PASSWORD_COST);
