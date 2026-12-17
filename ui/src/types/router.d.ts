import type { TWorkspace } from "@wrs/contract/auth";
import type { TPermission } from "@wrs/contract/permission";

import type { LayoutName } from "@/types/layout";

declare module "vue-router" {
  interface RouteMeta {
    layout?: LayoutName;
    title?: string;
    workspaces?: TWorkspace[];
    permissions?: TPermission[];
  }
}
