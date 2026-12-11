<script setup lang="ts">
import type { TPermission } from "@wrs/contract/permission";
import { PERMISSION_IMPLIES } from "@wrs/contract/rules/permissions";

import type { TOption, TPermissionLevelRow } from "@/types";

type TAccessLevel = "none" | "view" | "manage";

const LEVEL_RANK: Record<TAccessLevel, number> = {
  none: 0,
  view: 1,
  manage: 2,
};

const LEVEL_LABEL: Record<TAccessLevel, string> = {
  none: "No access",
  view: "View",
  manage: "Manage",
};

const THREE_LEVEL_OPTIONS: TOption<TAccessLevel>[] = [
  { value: "none", label: "No access" },
  { value: "view", label: "View" },
  { value: "manage", label: "Manage" },
];

const TWO_LEVEL_OPTIONS: TOption<TAccessLevel>[] = [
  { value: "none", label: "No access" },
  { value: "view", label: "View" },
];

const ORDERED_PERMISSIONS: TPermission[] = PERMISSION_GROUPS.flatMap((group) => [
  ...group.levels.flatMap((row) => (row.manage ? [row.view, row.manage] : [row.view])),
  ...group.tasks,
]);

const model = defineModel<TPermission[]>({ required: true });

const {
  baseline,
  baselineName = "Role",
  isReadOnly = false,
} = defineProps<{
  baseline?: TPermission[];
  baselineName?: string;
  isReadOnly?: boolean;
}>();

const currentSet = computed(() => new Set<TPermission>(model.value));
const baselineSet = computed(() => (baseline ? new Set<TPermission>(baseline) : undefined));

function toOrdered(set: Set<TPermission>): TPermission[] {
  return ORDERED_PERMISSIONS.filter((code) => set.has(code));
}

function addWithImplies(set: Set<TPermission>, code: TPermission) {
  let cursor: TPermission | undefined = code;

  while (cursor !== undefined && !set.has(cursor)) {
    set.add(cursor);
    cursor = PERMISSION_IMPLIES[cursor];
  }
}

function impliesTarget(code: TPermission, target: TPermission): boolean {
  let cursor = PERMISSION_IMPLIES[code];

  while (cursor !== undefined) {
    if (cursor === target) {
      return true;
    }

    cursor = PERMISSION_IMPLIES[cursor];
  }

  return false;
}

function removeWithDependents(set: Set<TPermission>, code: TPermission) {
  set.delete(code);

  for (const held of [...set]) {
    if (impliesTarget(held, code)) {
      set.delete(held);
    }
  }
}

function levelOf(set: Set<TPermission>, row: TPermissionLevelRow): TAccessLevel {
  if (row.manage && set.has(row.manage)) {
    return "manage";
  }

  if (set.has(row.view)) {
    return "view";
  }

  return "none";
}

function levelHint(row: TPermissionLevelRow): string {
  const level = levelOf(currentSet.value, row);

  if (level === "manage" && row.manage) {
    return PERMISSION_LABEL[row.manage];
  }

  if (level === "view") {
    return PERMISSION_LABEL[row.view];
  }

  return "";
}

function setLevel(row: TPermissionLevelRow, level: TAccessLevel) {
  const next = new Set<TPermission>(model.value);

  if (level === "manage" && row.manage) {
    addWithImplies(next, row.manage);
  } else if (level === "view") {
    addWithImplies(next, row.view);

    if (row.manage) {
      removeWithDependents(next, row.manage);
    }
  } else {
    removeWithDependents(next, row.view);

    if (row.manage) {
      removeWithDependents(next, row.manage);
    }
  }

  model.value = toOrdered(next);
}

function setTask(code: TPermission, isChecked: boolean) {
  const next = new Set<TPermission>(model.value);

  if (isChecked) {
    addWithImplies(next, code);
  } else {
    removeWithDependents(next, code);
  }

  model.value = toOrdered(next);
}

function levelDiff(row: TPermissionLevelRow) {
  const base = baselineSet.value;

  if (!base) {
    return undefined;
  }

  const current = levelOf(currentSet.value, row);
  const initial = levelOf(base, row);

  if (current === initial) {
    return undefined;
  }

  return {
    isAdded: LEVEL_RANK[current] > LEVEL_RANK[initial],
    baseLevel: initial,
    label: `${baselineName} role: ${LEVEL_LABEL[initial]}`,
  };
}

function taskDiff(code: TPermission) {
  const base = baselineSet.value;

  if (!base) {
    return undefined;
  }

  const isHeld = currentSet.value.has(code);
  const isInitial = base.has(code);

  if (isHeld === isInitial) {
    return undefined;
  }

  return {
    isAdded: isHeld,
    isInitial,
    label: `${baselineName} role: ${isInitial ? "On" : "Off"}`,
  };
}
</script>

<template>
  <PermissionSummary v-if="isReadOnly" :permissions="model" />

  <div v-else class="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-xs">
    <section
      v-for="group in PERMISSION_GROUPS"
      :key="group.area"
      :data-qa="`permission-group-${group.area}`"
      class="border-t border-zinc-200 py-1 first:border-t-0"
    >
      <div v-if="group.levels.some((row) => row.label != null)" class="px-5 pt-4 pb-1">
        <h3 class="text-base font-semibold text-zinc-900">{{ PERMISSION_AREA_LABEL[group.area] }}</h3>
      </div>

      <div
        v-for="row in group.levels"
        :key="row.view"
        class="flex flex-col gap-2.5 px-5 py-3 transition-colors sm:flex-row sm:items-center sm:justify-between sm:gap-6"
        :class="levelDiff(row) ? 'bg-brand-50/60' : ''"
      >
        <div class="flex min-w-0 flex-1 flex-col gap-1">
          <div class="flex flex-wrap items-center gap-2">
            <h3 v-if="row.label == null" class="text-base font-semibold text-zinc-900">
              {{ PERMISSION_AREA_LABEL[group.area] }}
            </h3>
            <span v-else class="text-sm font-medium text-zinc-900">{{ row.label }}</span>

            <template v-if="levelDiff(row)">
              <UiStatusPill :tone="levelDiff(row)!.isAdded ? 'ok' : 'warn'" :data-qa="`permission-changed-${row.view}`">
                {{ levelDiff(row)!.isAdded ? "Added" : "Removed" }}
              </UiStatusPill>
            </template>
          </div>

          <p v-if="levelHint(row)" :data-qa="`permission-level-hint-${row.view}`" class="text-xs leading-relaxed text-zinc-500">
            {{ levelHint(row) }}
          </p>

          <div v-if="levelDiff(row)" class="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
            <span>{{ levelDiff(row)!.label }}</span>
            <button
              type="button"
              :data-qa="`permission-reset-${row.view}`"
              class="font-semibold text-brand-700 hover:underline"
              @click="setLevel(row, levelDiff(row)!.baseLevel)"
            >
              Reset
            </button>
          </div>
        </div>

        <div :data-qa="`permission-level-${row.view}`" class="shrink-0 sm:w-64">
          <UiSegmentedControl
            :model-value="levelOf(currentSet, row)"
            :options="row.manage ? THREE_LEVEL_OPTIONS : TWO_LEVEL_OPTIONS"
            :label="row.label ?? PERMISSION_AREA_LABEL[group.area]"
            @update:model-value="setLevel(row, $event)"
          />
        </div>
      </div>

      <div v-if="group.tasks.length > 0" class="grid gap-2 px-5 pt-1 pb-3" :class="group.tasks.length > 1 ? 'sm:grid-cols-2' : 'grid-cols-1'">
        <div v-for="task in group.tasks" :key="task" class="flex flex-col gap-1.5 rounded-lg" :class="taskDiff(task) ? '-m-1.5 bg-brand-50/60 p-1.5' : ''">
          <div :data-qa="`permission-toggle-${task}`">
            <UiCheckbox :model-value="currentSet.has(task)" :label="PERMISSION_LABEL[task]" @update:model-value="setTask(task, $event)" />
          </div>

          <div v-if="taskDiff(task)" class="flex flex-wrap items-center gap-2 px-1 text-xs text-zinc-500">
            <UiStatusPill :tone="taskDiff(task)!.isAdded ? 'ok' : 'warn'" :data-qa="`permission-changed-${task}`">
              {{ taskDiff(task)!.isAdded ? "Added" : "Removed" }}
            </UiStatusPill>
            <span>{{ taskDiff(task)!.label }}</span>
            <button
              type="button"
              :data-qa="`permission-reset-${task}`"
              class="font-semibold text-brand-700 hover:underline"
              @click="setTask(task, taskDiff(task)!.isInitial)"
            >
              Reset
            </button>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>
