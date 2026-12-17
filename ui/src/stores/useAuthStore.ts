import { isAuthRetryableFetchError, type Session } from "@supabase/supabase-js";
import { START_LOCATION } from "vue-router";
import type { TLoginBody, TMe, TRole } from "@wrs/contract/auth";

import { ROUTES } from "@/types";
import { router } from "@/lib/router";
import { ApiError } from "@/lib/apiError";
import { getMe, getSession, login as loginRequest, onAuthStateChange, signOut } from "@/services/auth";

export const useAuthStore = defineStore(
  "auth",
  () => {
    const session = shallowRef<Session>();
    const isSessionPending = ref(false);
    const activeRole = ref<TRole>();
    const me = ref<TMe>();

    const toast = useToast();

    let hasStarted = false;

    const isAuthenticated = computed(() => session.value != null || isSessionPending.value);
    const meName = computed(() => (me.value != null ? fullName(me.value) : undefined));

    function clearState() {
      session.value = undefined;
      isSessionPending.value = false;
      activeRole.value = undefined;
      me.value = undefined;
    }

    async function endSession() {
      clearState();

      const { error } = await signOut();

      if (error != null) {
        console.error(error);
      }
    }

    async function loadMe() {
      try {
        const profile = await getMe();

        return profile;
      } catch (caught) {
        if (caught instanceof ApiError && caught.code === "auth.inactive") {
          await endSession();
        }

        throw caught;
      }
    }

    async function login(body: TLoginBody) {
      const { session: signedIn } = await loginRequest(body);

      session.value = signedIn;

      const profile = await loadMe();

      me.value = profile;
      activeRole.value = profile.roles.length === 1 ? profile.roles[0] : undefined;

      await persistStorage();
    }

    async function persistStorage() {
      if (activeRole.value === "rider") {
        await navigator.storage?.persist?.();
      }
    }

    async function fetchMe() {
      const profile = await loadMe();

      me.value = profile;

      if (activeRole.value != null && !profile.roles.includes(activeRole.value)) {
        activeRole.value = undefined;
      }
    }

    function switchRole(role: TRole) {
      if (!me.value?.roles.includes(role)) {
        throw new Error("Employee does not hold that role.");
      }

      activeRole.value = role;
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

      await endSession();

      return true;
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

      onAuthStateChange((event, next) => {
        if (event === "SIGNED_OUT") {
          handleSignedOut();

          return;
        }

        if (next != null) {
          session.value = next;
          isSessionPending.value = false;
        }
      });

      const { data, error } = await getSession();

      if (error != null && isAuthRetryableFetchError(error) && me.value != null) {
        isSessionPending.value = true;

        return;
      }

      session.value = data.session ?? undefined;

      if (session.value == null || session.value.user.id !== me.value?.id) {
        activeRole.value = undefined;
        me.value = undefined;
      } else if (activeRole.value != null && !me.value.roles.includes(activeRole.value)) {
        activeRole.value = undefined;
      }
    }

    return { session, activeRole, me, isAuthenticated, meName, login, fetchMe, switchRole, logout, start };
  },
  { persist: { pick: ["activeRole", "me"] } }
);
