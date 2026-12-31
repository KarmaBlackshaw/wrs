import { backend } from "@/lib/api/backend";

export function putFileObject(upload: { id: string; file: Blob }) {
  return backend.putFileObject(upload);
}

export function getFileBlob(id: string) {
  return backend.getFileBlob(id);
}

export function removeFile(id: string) {
  return backend.removeFile(id);
}
