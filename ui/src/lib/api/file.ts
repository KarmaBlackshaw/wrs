import { supabase, unwrapStorage } from "@/lib/api/supabase";

export function putFileObject({ id, file }: { id: string; file: Blob }) {
  return unwrapStorage(supabase.storage.from("files").upload(id, file, { contentType: file.type, upsert: false }));
}

export function getFileBlob(id: string) {
  return unwrapStorage(supabase.storage.from("files").download(id));
}

export function removeFile(id: string) {
  return unwrapStorage(supabase.storage.from("files").remove([id]));
}
