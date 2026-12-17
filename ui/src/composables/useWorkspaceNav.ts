import type { ComputedRef } from "vue";
import type { TWorkspace } from "@wrs/contract/auth";

import { WORKSPACE_NAV } from "@/constants/workspace";
import type { TShellItem } from "@/types";

export function useWorkspaceNav(workspace: TWorkspace): ComputedRef<TShellItem[]> {
  const authStore = useAuthStore();

  return computed(() => {
    const result: TShellItem[] = [];

    for (const item of WORKSPACE_NAV[workspace]) {
      const firstPermitted = item.links.find((link) => authStore.canOpen(link.to));

      if (firstPermitted == null) {
        continue;
      }

      const children = item.children?.filter((child) => authStore.canOpen(child.to));

      result.push({
        label: item.label,
        to: firstPermitted.to,
        match: item.links.map((link) => link.to),
        icon: item.icon,
        activeIcon: item.activeIcon,
        ...(children != null && children.length > 0 ? { children } : {}),
      });
    }

    return result;
  });
}
