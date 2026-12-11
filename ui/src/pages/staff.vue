<script setup lang="ts">
definePage({ meta: { workspaces: ["staff", "cashier"], permissions: ["inventory.logs"] } });
</script>

<template>
  <RouterView />
</template>
