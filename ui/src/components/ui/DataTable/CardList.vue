<script setup lang="ts" generic="T extends Record<string, unknown>">
import { TABLE_ACTIONS_KEY, TABLE_CELL_PASSTHROUGH_CLASS } from "@/constants/table";
import type { TTableColumn } from "@/types";

const {
  columns,
  rows,
  rowKey,
  clickable = false,
  activeKey,
} = defineProps<{
  columns: TTableColumn[];
  rows: T[];
  rowKey: (row: T) => string | number;
  clickable?: boolean;
  activeKey?: string | number;
}>();

const emit = defineEmits<{
  "row-click": [row: T];
}>();

const cardColumns = computed(() => {
  const cellColumns = columns.filter((column) => column.key !== TABLE_ACTIONS_KEY);
  const hasDeclaredTitle = cellColumns.some((column) => column.card === "title");
  const roleOf = (column: TTableColumn) => column.card ?? (!hasDeclaredTitle && column.key === columns[0]?.key ? "title" : "detail");

  return {
    titleColumns: cellColumns.filter((column) => roleOf(column) === "title"),
    asideColumns: cellColumns.filter((column) => roleOf(column) === "aside"),
    detailColumns: cellColumns.filter((column) => roleOf(column) === "detail"),
    hasActions: cellColumns.length !== columns.length,
  };
});

const passthroughClass = computed(() => (clickable ? ["relative", TABLE_CELL_PASSTHROUGH_CLASS] : []));

function isActive(row: T) {
  return activeKey != null && rowKey(row) === activeKey;
}
</script>

<template>
  <div v-if="rows.length === 0">
    <slot name="empty"></slot>
  </div>
  <ul v-else class="@container divide-y divide-zinc-200">
    <li
      v-for="row in rows"
      :key="rowKey(row)"
      :data-qa="`data-table-row-${rowKey(row)}`"
      class="relative px-5 py-4"
      :class="isActive(row) ? 'bg-brand-50' : clickable ? 'transition-colors hover:bg-zinc-50 active:bg-zinc-50' : ''"
    >
      <div class="flex items-start gap-3">
        <button
          v-if="clickable"
          type="button"
          class="min-w-0 flex-1 cursor-pointer text-left font-medium text-zinc-900 after:absolute after:inset-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600"
          :data-qa="`row-open-${rowKey(row)}`"
          @click="emit('row-click', row)"
        >
          <span v-for="column in cardColumns.titleColumns" :key="column.key" :data-qa="`cell-${rowKey(row)}-${column.key}`" class="block">
            <slot :name="`cell-${column.key}`" :row="row">{{ row[column.key] }}</slot>
          </span>
        </button>
        <div v-else class="min-w-0 flex-1 font-medium text-zinc-900" data-qa="data-table-card-title">
          <div v-for="column in cardColumns.titleColumns" :key="column.key" :data-qa="`cell-${rowKey(row)}-${column.key}`">
            <slot :name="`cell-${column.key}`" :row="row">{{ row[column.key] }}</slot>
          </div>
        </div>
        <div
          v-for="column in cardColumns.asideColumns"
          :key="column.key"
          :data-qa="`cell-${rowKey(row)}-${column.key}`"
          class="shrink-0 text-right"
          :class="[column.align === 'right' ? 'tabular-nums' : '', passthroughClass]"
        >
          <slot :name="`cell-${column.key}`" :row="row">{{ row[column.key] }}</slot>
        </div>
        <div v-if="cardColumns.hasActions" class="peer relative z-10 shrink-0 empty:hidden" data-qa="data-table-card-actions">
          <slot :name="`cell-${TABLE_ACTIONS_KEY}`" :row="row"></slot>
        </div>
        <IconCaretRight v-if="clickable" class="size-5 shrink-0 text-zinc-400" :class="cardColumns.hasActions ? 'hidden peer-empty:block' : ''" />
      </div>
      <dl
        v-if="cardColumns.detailColumns.length > 0"
        class="mt-2 grid grid-cols-[7rem_1fr] gap-x-3 gap-y-1 text-sm @xl:grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] @xl:gap-x-4 @xl:gap-y-2"
      >
        <div v-for="column in cardColumns.detailColumns" :key="column.key" class="contents @xl:block">
          <dt class="text-zinc-500 @xl:text-xs">{{ column.label }}</dt>
          <dd
            :data-qa="`cell-${rowKey(row)}-${column.key}`"
            class="min-w-0 break-words text-zinc-900"
            :class="[column.align === 'right' ? 'tabular-nums @xl:whitespace-nowrap' : '', passthroughClass]"
          >
            <slot :name="`cell-${column.key}`" :row="row">{{ row[column.key] }}</slot>
          </dd>
        </div>
      </dl>
    </li>
  </ul>
</template>
