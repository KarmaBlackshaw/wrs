<script setup lang="ts">
import { ROUTES } from "@/types";

useSyncSession();

const items = useWorkspaceNav("staff");
</script>

<template>
  <LayoutOfflineBanner />
  <LayoutShell :items="items" :home="ROUTES.STAFF.LOGS">
    <template #header-extra>
      <SyncStatusPill />
    </template>
  </LayoutShell>
</template>
