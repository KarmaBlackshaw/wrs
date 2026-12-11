export function useSyncSession() {
  const syncStore = useSyncStore();

  onMounted(() => syncStore.start());
  onUnmounted(() => syncStore.stop());
}
