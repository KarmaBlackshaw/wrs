<script setup lang="ts">
const syncStore = useSyncStore();
</script>

<template>
  <div
    v-if="!syncStore.isConnected"
    role="status"
    data-qa="offline-banner"
    class="bg-amber-50 py-2 pr-[max(1rem,env(safe-area-inset-right))] pl-[max(1rem,env(safe-area-inset-left))] text-sm font-medium text-amber-800 lg:pr-6 lg:pl-70"
  >
    You're offline. You see saved data, and changes sync when you reconnect.
  </div>
</template>
