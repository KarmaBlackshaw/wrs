<script setup lang="ts" generic="T extends Record<string, unknown>">
import { breakpointsTailwind } from "@vueuse/core";

import { TABLE_ACTIONS_COLUMN } from "@/constants/table";
import type { TRowAction, TTab, TTableColumn } from "@/types";

const { columns, rows, rowActions, total, isLoading, error, bare, rowLabel } = defineProps<{
  columns: TTableColumn[];
  rows: T[];
  rowKey: (row: T) => string | number;
  clickable?: boolean;
  activeKey?: string | number;
  title?: string;
  icon?: Component;
  tabs?: TTab[];
  rowActions?: (row: T) => TRowAction[];
  total?: number;
  isLoading?: boolean;
  error?: string;
  bare?: boolean;
  rowLabel?: (row: T) => string;
}>();

const emit = defineEmits<{
  "row-click": [row: T];
  retry: [];
}>();

const allColumns = computed(() => (rowActions ? [...columns, TABLE_ACTIONS_COLUMN] : columns));
const count = computed(() => (isLoading || error ? undefined : (total ?? rows.length)));
const isWideScreen = useBreakpoints(breakpointsTailwind).greaterOrEqual("md");
const container = useTemplateRef("container");
const containerWidth = ref(0);
const overflowWidth = ref<number>();
const isTableLayout = computed(() => isWideScreen.value && (overflowWidth.value == null || containerWidth.value >= overflowWidth.value));

useResizeObserver(container, ([entry]) => {
  // Switching layout resizes the observed box; applying the width a frame later keeps that out of this observer pass.
  requestAnimationFrame(() => (containerWidth.value = entry?.contentRect.width ?? 0));
});

watch([() => rows, allColumns], () => (overflowWidth.value = undefined));
watch([isTableLayout, containerWidth, () => rows, allColumns, () => isLoading], recordOverflow, { flush: "post", immediate: true });

function recordOverflow() {
  const table = container.value?.querySelector("table");

  if (isTableLayout.value && table != null && container.value != null && table.offsetWidth > container.value.clientWidth) {
    overflowWidth.value = table.offsetWidth;
  }
}
</script>

<template>
  <UiPanel :bare="bare" :title="title" :icon="icon" :count="count" :tabs="tabs">
    <template v-if="$slots.actions" #actions>
      <slot name="actions"></slot>
    </template>
    <template v-if="$slots.filters" #filters>
      <slot name="filters"></slot>
    </template>
    <div :aria-busy="isLoading">
      <UiEmptyState v-if="error" title="Couldn't load" :description="error">
        <template #action>
          <UiButton variant="secondary" data-qa="data-table-retry" @click="emit('retry')">Retry</UiButton>
        </template>
      </UiEmptyState>
      <template v-else>
        <div v-if="isLoading && rows.length === 0" class="flex flex-col gap-3 px-5 py-4">
          <div v-for="n in 5" :key="n" class="h-4 animate-pulse rounded bg-zinc-100 motion-reduce:animate-none"></div>
        </div>
        <div v-else ref="container" :class="{ 'opacity-60': isLoading }">
          <UiTable
            v-if="isTableLayout"
            data-qa="data-table-table"
            :columns="allColumns"
            :rows="rows"
            :row-key="rowKey"
            :clickable="clickable"
            :active-key="activeKey"
            @row-click="(row) => emit('row-click', row)"
          >
            <template v-for="column in columns" :key="column.key" #[`cell-${column.key}`]="{ row }">
              <slot :name="`cell-${column.key}`" :row="row">{{ row[column.key] }}</slot>
            </template>
            <template v-if="rowActions" #cell-actions="{ row }">
              <UiDataTableRowActions v-if="rowActions(row).length > 0" :actions="rowActions(row)" :label="rowLabel?.(row)" />
            </template>
            <template #empty>
              <slot name="empty"></slot>
            </template>
          </UiTable>
          <UiDataTableCardList
            v-else
            data-qa="data-table-cards"
            :columns="allColumns"
            :rows="rows"
            :row-key="rowKey"
            :clickable="clickable"
            :active-key="activeKey"
            @row-click="(row) => emit('row-click', row)"
          >
            <template v-for="column in columns" :key="column.key" #[`cell-${column.key}`]="{ row }">
              <slot :name="`cell-${column.key}`" :row="row">{{ row[column.key] }}</slot>
            </template>
            <template v-if="rowActions" #cell-actions="{ row }">
              <UiDataTableRowActions v-if="rowActions(row).length > 0" :actions="rowActions(row)" :label="rowLabel?.(row)" />
            </template>
            <template #empty>
              <slot name="empty"></slot>
            </template>
          </UiDataTableCardList>
        </div>
        <div v-if="$slots.footer" class="border-t border-zinc-200 px-5 py-3">
          <slot name="footer"></slot>
        </div>
      </template>
    </div>
  </UiPanel>
</template>
