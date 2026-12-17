import { getFileBlob } from "@/services/file";

export function useFilePreview(fileId: () => string, isEnabled: () => boolean) {
  const url = ref<string>();
  const { data } = useResource(async () => (isEnabled() ? getFileBlob(fileId()) : undefined), { watch: fileId });

  function revoke() {
    if (url.value != null) {
      URL.revokeObjectURL(url.value);
    }
  }

  watch(data, (blob) => {
    revoke();
    url.value = blob != null ? URL.createObjectURL(blob) : undefined;
  });

  onScopeDispose(revoke);

  return { url: readonly(url) };
}
