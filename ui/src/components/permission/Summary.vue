<script setup lang="ts">
import type { TPermission } from "@wrs/contract/permission";

const { permissions } = defineProps<{
  permissions: TPermission[];
}>();

const rows = computed(() => {
  const held = new Set<TPermission>(permissions);

  return PERMISSION_GROUPS.map((group) => {
    const items: string[] = [];

    for (const row of group.levels) {
      if (row.manage && held.has(row.manage)) {
        items.push(PERMISSION_LABEL[row.manage]);
      } else if (held.has(row.view)) {
        items.push(PERMISSION_LABEL[row.view]);
      }
    }

    for (const task of group.tasks) {
      if (held.has(task)) {
        items.push(PERMISSION_LABEL[task]);
      }
    }

    return {
      area: group.area,
      label: PERMISSION_AREA_LABEL[group.area],
      items,
    };
  });
});
</script>

<template>
  <div class="flex flex-col divide-y divide-zinc-200">
    <div
      v-for="row in rows"
      :key="row.area"
      :data-qa="`permission-summary-${row.area}`"
      class="grid grid-cols-1 gap-1 py-2.5 text-sm first:pt-0 last:pb-0 sm:grid-cols-[200px_1fr] sm:gap-3"
    >
      <div class="text-zinc-500">{{ row.label }}</div>
      <div v-if="row.items.length > 0" class="leading-relaxed text-zinc-900">
        {{ row.items.join(" · ") }}
      </div>
      <div v-else class="text-zinc-400">No access</div>
    </div>
  </div>
</template>
