<script setup lang="ts">
import kebabCase from "lodash/kebabCase";
import type { TTab } from "@/types";

defineProps<{
  tabs: TTab[];
}>();
</script>

<template>
  <nav class="grid grid-cols-2 gap-2 sm:flex sm:gap-3 sm:overflow-x-auto" aria-label="Tabs">
    <RouterLink
      v-for="tab in tabs"
      :key="tab.to"
      :to="tab.to"
      :data-qa="`tabs-${kebabCase(tab.label)}`"
      class="flex flex-1 items-center justify-center gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-center text-sm leading-tight font-medium whitespace-normal text-zinc-600 transition-colors odd:last:col-span-2 hover:border-zinc-300 hover:text-zinc-900 focus-visible:outline-2 focus-visible:outline-brand-600 aria-[current=page]:border-brand-600 aria-[current=page]:font-semibold aria-[current=page]:text-brand-700 sm:min-w-40 sm:justify-start sm:text-left sm:leading-normal sm:whitespace-nowrap"
    >
      {{ tab.label }}
      <span v-if="tab.count != null" class="rounded border border-zinc-200 bg-zinc-100 px-1.5 text-xs font-medium text-zinc-600">
        {{ tab.count }}
      </span>
    </RouterLink>
  </nav>
</template>
