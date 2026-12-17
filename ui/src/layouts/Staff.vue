<script setup lang="ts">
import { IconClipboardText, IconClipboardTextFill, IconUserCircle, IconUserCircleFill } from "@/components";
import { ROUTES } from "@/types";

useSyncSession();

const items = [
  { label: "Logs", to: ROUTES.STAFF.LOGS, icon: IconClipboardText, activeIcon: IconClipboardTextFill },
  { label: "Me", to: ROUTES.ME.INDEX, icon: IconUserCircle, activeIcon: IconUserCircleFill },
];
</script>

<template>
  <LayoutOfflineBanner />
  <LayoutShell :items="items" :home="ROUTES.STAFF.LOGS">
    <template #header-extra>
      <SyncStatusPill />
    </template>
  </LayoutShell>
</template>
