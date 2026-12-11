import { supabase, unwrap, unwrapStorage } from "@/lib/supabase";

export async function uploadFile(file: File) {
  const id = crypto.randomUUID();
  const upload = supabase.storage.from("files").upload(id, file, { contentType: file.type, upsert: false });

  await unwrapStorage(upload);

  return unwrap(supabase.rpc("create_file", { body: { id, originalName: file.name } }));
}

export function getFileBlob(id: string) {
  return unwrapStorage(supabase.storage.from("files").download(id));
}

export function removeFile(id: string) {
  return unwrapStorage(supabase.storage.from("files").remove([id]));
}
