import type { ComputedRef, MaybeRefOrGetter } from "vue";

import type { TTab } from "@/types";

export function usePermittedTabs(tabs: MaybeRefOrGetter<readonly TTab[]>): ComputedRef<TTab[]> {
  const authStore = useAuthStore();

  return computed(() => toValue(tabs).filter((tab) => authStore.canOpen(tab.to)));
}
