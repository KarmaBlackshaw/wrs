<script setup lang="ts">
definePage({ meta: { title: "Home" } });

const authStore = useAuthStore();
const router = useRouter();

router.replace(authStore.homeRoute);
</script>

<template>
  <div></div>
</template>
