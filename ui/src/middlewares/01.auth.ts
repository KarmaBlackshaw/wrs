import { ROUTES, WORKSPACE_LABEL, type Middleware } from "@/types";

const PUBLIC_PATHS = new Set<string>([ROUTES.LOGIN]);

let hasRehydrated = false;

const auth: Middleware = async (to) => {
  const isPublic = PUBLIC_PATHS.has(to.path);
  const authStore = useAuthStore();
  const toast = useToast();

  if (!hasRehydrated) {
    hasRehydrated = true;

    try {
      await authStore.start();

      if (authStore.isAuthenticated && navigator.onLine) {
        await authStore.fetchMe();
      }
    } catch (error) {
      console.error(error);
    }
  }

  if (!isPublic && !authStore.isAuthenticated) {
    return { path: ROUTES.LOGIN, query: { redirect: to.fullPath } };
  }

  if (isPublic && authStore.isAuthenticated && authStore.activeWorkspace != null) {
    return authStore.homeRoute;
  }

  if (!isPublic && authStore.activeWorkspace == null) {
    return { path: ROUTES.LOGIN, query: { redirect: to.fullPath } };
  }

  const activeWorkspace = authStore.activeWorkspace;

  if (activeWorkspace == null) {
    return;
  }

  const fallback = authStore.homeRoute === to.path ? ROUTES.ME.INDEX : authStore.homeRoute;
  const requiredWorkspaces = to.meta.workspaces;

  if (requiredWorkspaces != null && !requiredWorkspaces.includes(activeWorkspace)) {
    toast.show(`Not available in ${WORKSPACE_LABEL[activeWorkspace]}`, "warning");

    return fallback;
  }

  const requiredPermissions = to.meta.permissions;

  if (requiredPermissions != null && requiredPermissions.length > 0 && !authStore.hasPermission(...requiredPermissions)) {
    toast.show("You don't have access to that page.", "warning");

    return fallback;
  }
};

export default auth;
