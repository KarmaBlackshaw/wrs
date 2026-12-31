import { START_LOCATION } from "vue-router";
import type { TLoginBody, TMe, TWorkspace } from "@wrs/contract/auth";
import type { TPermission } from "@wrs/contract/permission";

import { AUTH_STATE_KEY } from "@/constants/auth";
import { WORKSPACE_NAV } from "@/constants/workspace";
import { ROUTES, WORKSPACE_HOME, type TSession } from "@/types";
import { router } from "@/lib/router";
import { ApiError } from "@/lib/api/apiError";
import { getMe, getSession, login as loginRequest, onSessionChange, signOut } from "@/services/auth";

export const useAuthStore = defineStore(
  "auth",
  () => {
    const session = shallowRef<TSession>();
    const isSessionPending = ref(false);
    const activeWorkspace = ref<TWorkspace>();
    const me = ref<TMe>();

    const toast = useToast();

    let hasStarted = false;

    const isAuthenticated = computed(() => session.value != null || isSessionPending.value);
    const meName = computed(() => (me.value != null ? fullName(me.value) : undefined));

    function hasPermission(...codes: TPermission[]) {
      if (me.value == null) {
        return false;
      }

      return codes.some((code) => me.value?.permissions.includes(code));
    }

    function canOpen(to: string) {
      if (activeWorkspace.value == null) {
        return false;
      }

      const { meta } = router.resolve(to);

      if (meta.workspaces != null && !meta.workspaces.includes(activeWorkspace.value)) {
        return false;
      }

      if (meta.permissions != null && meta.permissions.length > 0 && !hasPermission(...meta.permissions)) {
        return false;
      }

      return true;
    }

    const homeRoute = computed(() => {
      if (activeWorkspace.value == null) {
        return ROUTES.LOGIN;
      }

      const defaultHome = WORKSPACE_HOME[activeWorkspace.value];

      if (canOpen(defaultHome)) {
        return defaultHome;
      }

      const firstLink = WORKSPACE_NAV[activeWorkspace.value].flatMap((item) => item.links).find((link) => canOpen(link.to));

      return firstLink?.to ?? ROUTES.ME.INDEX;
    });

    function resolveWorkspace(workspaces: readonly TWorkspace[]) {
      if (workspaces.length === 1) {
        return workspaces[0];
      }

      if (activeWorkspace.value != null && workspaces.includes(activeWorkspace.value)) {
        return activeWorkspace.value;
      }

      return undefined;
    }

    function clearState() {
      session.value = undefined;
      isSessionPending.value = false;
      activeWorkspace.value = undefined;
      me.value = undefined;
    }

    async function endSession() {
      try {
        await signOut(clearState);

        return true;
      } catch (caught) {
        if (!(caught instanceof ApiError)) {
          throw caught;
        }

        toast.show(caught.message, "error");

        return false;
      }
    }

    async function loadMe() {
      try {
        const profile = await getMe();

        return profile;
      } catch (caught) {
        if (caught instanceof ApiError && caught.code === "auth.inactive") {
          clearState();
          await logout({ isForced: true });
        }

        throw caught;
      }
    }

    async function login(body: TLoginBody) {
      const { session: signedIn } = await loginRequest(body);

      session.value = signedIn;

      const profile = await loadMe();

      if (signedIn == null) {
        session.value = { user: { id: profile.id } };
      }

      me.value = profile;
      activeWorkspace.value = resolveWorkspace(profile.workspaces);

      await persistStorage();
    }

    async function persistStorage() {
      if (activeWorkspace.value === "rider") {
        await navigator.storage?.persist?.();
      }
    }

    async function fetchMe() {
      const profile = await loadMe();

      if (me.value != null && profile.id !== me.value.id) {
        handleSignedOut();

        return;
      }

      me.value = profile;
      activeWorkspace.value = resolveWorkspace(profile.workspaces);
    }

    function switchWorkspace(workspace: TWorkspace) {
      if (!me.value?.workspaces.includes(workspace)) {
        throw new Error("Employee does not have that workspace.");
      }

      activeWorkspace.value = workspace;
      persistStorage();
    }

    async function logout({ isForced = false } = {}) {
      if (!isForced) {
        const sync = useSyncStore();
        const count = sync.pending.length;

        if (count > 0) {
          toast.show(`You have ${count} unsynced ${count === 1 ? "item" : "items"}. Connect and wait for 'Synced' before logging out.`, "warning");

          return false;
        }
      }

      return endSession();
    }

    function handleSignedOut() {
      const hasState = me.value != null;
      const currentRoute = router.currentRoute.value;

      clearState();

      if (hasState && currentRoute !== START_LOCATION && currentRoute.path !== ROUTES.LOGIN) {
        router.push({ path: ROUTES.LOGIN, query: { redirect: currentRoute.fullPath } });
      }
    }

    async function start() {
      if (hasStarted) {
        return;
      }

      hasStarted = true;
      localStorage.removeItem("auth");

      onSessionChange({
        onSession: (next) => {
          session.value = next;
          isSessionPending.value = false;
        },
        onSignedOut: handleSignedOut,
      });

      const { session: current, isUnconfirmed } = await getSession();

      if (isUnconfirmed && me.value != null) {
        isSessionPending.value = true;

        return;
      }

      session.value = current;

      if (session.value == null || session.value.user.id !== me.value?.id) {
        activeWorkspace.value = undefined;
        me.value = undefined;
      } else {
        activeWorkspace.value = resolveWorkspace(me.value.workspaces);
      }
    }

    return {
      session,
      activeWorkspace,
      me,
      isAuthenticated,
      meName,
      homeRoute,
      login,
      fetchMe,
      switchWorkspace,
      hasPermission,
      canOpen,
      logout,
      start,
    };
  },
  { persist: { key: AUTH_STATE_KEY, pick: ["activeWorkspace", "me"] } }
);
