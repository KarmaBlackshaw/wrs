<script setup lang="ts">
import { ROUTES } from "@/types";

useSyncSession();

const items = useWorkspaceNav("rider");
</script>

<template>
  <LayoutShell :items="items" :home="ROUTES.RIDER.INDEX">
    <template #header-extra>
      <SyncStatusPill />
    </template>
  </LayoutShell>
</template>
