<script setup lang="ts">
import { ROUTES } from "@/types";

useSyncSession();

const items = useWorkspaceNav("cashier");
</script>

<template>
  <LayoutOfflineBanner />
  <LayoutShell :items="items" :home="ROUTES.CASHIER.INDEX">
    <template #header-extra>
      <SyncStatusPill />
    </template>
  </LayoutShell>
</template>
