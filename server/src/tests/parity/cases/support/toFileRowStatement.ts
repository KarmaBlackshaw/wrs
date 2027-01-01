import { OWNER_ID } from "../../constants/employees.ts";
import { SETUP_TIME } from "./setupTime.ts";

type TFileRowOptions = { id: string; uploadedBy?: string; createdAt?: string };

export const toFileRowStatement = ({ id, uploadedBy = OWNER_ID, createdAt = SETUP_TIME }: TFileRowOptions) =>
  `insert into public.files (id, original_name, mime, size, uploaded_by, created_at, updated_at) values ('${id}', 'counter.png', 'image/png', 10, '${uploadedBy}', '${createdAt}', '${SETUP_TIME}')`;
