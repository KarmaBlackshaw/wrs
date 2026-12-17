import type { Component } from "vue";
import type { TWorkspace } from "@wrs/contract/auth";

import type { LayoutName } from "@/types";

const layouts = import.meta.glob<Component>("@/layouts/*.vue", { eager: true, import: "default" });

const WORKSPACE_LAYOUT: Record<TWorkspace, LayoutName> = {
  owner: "Owner",
  cashier: "Cashier",
  rider: "Rider",
  staff: "Staff",
};

export function useLayout() {
  const route = useRoute();
  const authStore = useAuthStore();

  const layoutName = computed<LayoutName>(() => {
    if (route.meta.layout) {
      return route.meta.layout;
    }

    return authStore.activeWorkspace ? WORKSPACE_LAYOUT[authStore.activeWorkspace] : "Auth";
  });

  const layout = computed(() => layouts[`/src/layouts/${layoutName.value}.vue`]);

  return { layout };
}
