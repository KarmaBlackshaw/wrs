import { callRpc } from "@/lib/api/callRpc";

export { getFileBlob, putFileObject, removeFile } from "@/lib/api/file";

export function createFile(body: { id: string; originalName: string }) {
  return callRpc("create_file", { body });
}
