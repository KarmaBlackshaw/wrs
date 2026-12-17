<script setup lang="ts">
import { ROUTES } from "@/types";

useSyncSession();

const items = useWorkspaceNav("owner");
</script>

<template>
  <LayoutOfflineBanner />
  <LayoutShell :items="items" :home="ROUTES.OWNER.INDEX">
    <template #header-extra>
      <SyncStatusPill />
    </template>
  </LayoutShell>
</template>
