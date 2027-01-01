import { OWNER_ID } from "../../constants/employees.ts";
import { SETUP_TIME } from "./setupTime.ts";

type TUploadOptions = { id: string; mime?: string; size?: number | string; uploaderId?: string };

export const toUploadStatement = ({ id, mime, size, uploaderId = OWNER_ID }: TUploadOptions) => {
  const mimeFields = mime == null ? [] : [`'mimetype', '${mime}'`];
  const sizeFields = size == null ? [] : [typeof size === "string" ? `'size', '${size}'` : `'size', ${size}`];
  const metadata = `jsonb_build_object(${[...mimeFields, ...sizeFields].join(", ")})`;

  return `do $$ begin if to_regclass('storage.objects') is not null then insert into storage.objects (id, bucket_id, name, owner_id, metadata, created_at, updated_at) values (md5('${id}')::uuid, 'files', '${id}', '${uploaderId}', ${metadata}, '${SETUP_TIME}', '${SETUP_TIME}'); end if; end $$`;
};
