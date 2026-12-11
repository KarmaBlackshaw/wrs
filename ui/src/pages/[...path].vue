<script setup lang="ts">
definePage({ meta: { title: "Not found" } });

const authStore = useAuthStore();
</script>

<template>
  <div class="flex flex-col items-start gap-2 p-6">
    <h1 class="text-2xl font-semibold">Page not found</h1>
    <RouterLink :to="authStore.homeRoute" class="text-sm underline">Back home</RouterLink>
  </div>
</template>
