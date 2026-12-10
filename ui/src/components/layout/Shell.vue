<script setup lang="ts">
import kebabCase from "lodash/kebabCase";
import type { TTab } from "@/types";

const { items, home } = defineProps<{
  items: { label: string; to: string; icon: Component; activeIcon: Component; children?: TTab[] }[];
  home: string;
}>();

const MAX_TABS = 6;
const TABS_BEFORE_MORE = 4;

const route = useRoute();
const isDrawerOpen = ref(false);

const hasMore = computed(() => items.length > MAX_TABS);
const tabItems = computed(() => (hasMore.value ? items.slice(0, TABS_BEFORE_MORE) : items));
const isMoreActive = computed(() => isDrawerOpen.value || !tabItems.value.some(({ to }) => isActive(to)));

watch(
  () => route.path,
  () => (isDrawerOpen.value = false)
);

function isActive(to: string) {
  return route.path === to || (to !== home && route.path.startsWith(`${to}/`));
}
</script>

<template>
  <div class="min-h-dvh bg-zinc-50 text-zinc-900 [--tabbar-h:calc(4rem+1px+env(safe-area-inset-bottom))] lg:[--tabbar-h:0px]">
    <aside
      class="fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-zinc-200 bg-white transition-transform duration-200 motion-reduce:transition-none lg:translate-x-0"
      :class="[isDrawerOpen ? 'translate-x-0 shadow-xl' : '-translate-x-full', hasMore ? '' : 'max-lg:hidden']"
    >
      <RouterLink
        :to="home"
        class="flex h-14 shrink-0 items-center gap-3 border-b border-zinc-200 px-5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600"
      >
        <span class="grid size-9 place-items-center rounded-lg bg-brand-700 text-white">
          <IconDropFill class="size-5" />
        </span>
        <span class="flex flex-col leading-tight">
          <span class="text-base font-semibold tracking-tight">WRS</span>
          <span class="text-xs text-zinc-500">Water refilling station</span>
        </span>
      </RouterLink>

      <nav class="flex flex-1 flex-col gap-0.5 overflow-y-auto p-3" aria-label="Main">
        <template v-for="item in items" :key="item.to">
          <RouterLink
            :to="item.to"
            :aria-current="isActive(item.to) && !item.children ? 'page' : undefined"
            class="flex h-9 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors hover:bg-zinc-100 hover:text-zinc-900 focus-visible:outline-2 focus-visible:outline-brand-600 aria-[current=page]:bg-brand-50 aria-[current=page]:text-brand-800"
            :class="item.children && isActive(item.to) ? 'text-zinc-900' : 'text-zinc-600'"
          >
            <component :is="isActive(item.to) ? item.activeIcon : item.icon" class="size-5 shrink-0" />
            {{ item.label }}
          </RouterLink>
          <div v-if="item.children && isActive(item.to)" class="ml-5.5 flex flex-col gap-0.5 border-l border-zinc-200 pl-3">
            <RouterLink
              v-for="child in item.children"
              :key="child.to"
              :to="child.to"
              :aria-current="route.path === child.to ? 'page' : undefined"
              class="flex h-8 items-center rounded-lg px-3 text-sm text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 focus-visible:outline-2 focus-visible:outline-brand-600 aria-[current=page]:bg-brand-50 aria-[current=page]:font-medium aria-[current=page]:text-brand-800"
            >
              {{ child.label }}
            </RouterLink>
          </div>
        </template>
      </nav>
    </aside>

    <div v-if="isDrawerOpen" class="fixed inset-0 z-30 bg-zinc-950/40 lg:hidden" aria-hidden="true" @click="isDrawerOpen = false"></div>

    <div class="flex min-h-dvh min-w-0 flex-col lg:pl-64">
      <header
        class="sticky top-0 z-20 flex h-14 min-w-0 items-center gap-3 border-b border-zinc-200 bg-white/90 pr-[max(1rem,env(safe-area-inset-right))] pl-[max(1rem,env(safe-area-inset-left))] backdrop-blur lg:px-6"
      >
        <RouterLink :to="home" class="flex shrink-0 items-center gap-2 lg:hidden">
          <span class="grid size-8 place-items-center rounded-lg bg-brand-700 text-white">
            <IconDropFill class="size-4" />
          </span>
          <span class="text-base font-semibold tracking-tight">WRS</span>
        </RouterLink>
        <LayoutHeaderActions>
          <slot name="header-extra"></slot>
        </LayoutHeaderActions>
      </header>

      <main
        class="min-w-0 flex-1 pt-5 pr-[max(1rem,env(safe-area-inset-right))] pb-[calc(var(--tabbar-h,0px)+1.5rem)] pl-[max(1rem,env(safe-area-inset-left))] lg:px-6"
      >
        <RouterView />
      </main>
    </div>

    <nav
      class="fixed inset-x-0 bottom-0 z-30 grid auto-cols-fr grid-flow-col border-t border-zinc-200 bg-white pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] lg:hidden"
      aria-label="Main"
    >
      <RouterLink
        v-for="item in tabItems"
        :key="item.to"
        :to="item.to"
        :data-qa="`shell-tab-${kebabCase(item.label)}`"
        :aria-current="isActive(item.to) ? 'page' : undefined"
        class="flex h-16 flex-col items-center justify-center gap-1 text-xs font-medium text-zinc-500 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600 aria-[current=page]:text-brand-700"
      >
        <component :is="isActive(item.to) ? item.activeIcon : item.icon" class="size-6" />
        {{ item.label }}
      </RouterLink>
      <button
        v-if="hasMore"
        type="button"
        data-qa="shell-tab-more"
        class="flex h-16 flex-col items-center justify-center gap-1 text-xs font-medium focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600"
        :class="isMoreActive ? 'text-brand-700' : 'text-zinc-500'"
        @click="isDrawerOpen = !isDrawerOpen"
      >
        <IconList class="size-6" />
        More
      </button>
    </nav>
  </div>
</template>
