import { supabase, unwrap, unwrapStorage } from "@/lib/supabase";

export function putFileObject({ id, file }: { id: string; file: Blob }) {
  return unwrapStorage(supabase.storage.from("files").upload(id, file, { contentType: file.type, upsert: false }));
}

export function createFile(body: { id: string; originalName: string }) {
  return unwrap(supabase.rpc("create_file", { body }));
}

export function getFileBlob(id: string) {
  return unwrapStorage(supabase.storage.from("files").download(id));
}

export function removeFile(id: string) {
  return unwrapStorage(supabase.storage.from("files").remove([id]));
}
