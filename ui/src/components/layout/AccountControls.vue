<script setup lang="ts">
import { ROUTES, WORKSPACE_LABEL, type TWorkspace } from "@/types";

const authStore = useAuthStore();
const router = useRouter();

const activeWorkspace = computed({
  get: () => authStore.activeWorkspace,
  set: (workspace: TWorkspace | null | undefined) => {
    if (workspace == null) {
      return;
    }

    authStore.switchWorkspace(workspace);
    router.push(authStore.homeRoute);
  },
});

async function logout() {
  const isLoggedOut = await authStore.logout();

  if (isLoggedOut) {
    router.push(ROUTES.LOGIN);
  }
}

const workspaceOptions = computed(() => authStore.me?.workspaces.map((workspace) => ({ value: workspace, label: WORKSPACE_LABEL[workspace] })) ?? []);
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiSelect
      v-if="authStore.me && authStore.me.workspaces.length > 1"
      v-model="activeWorkspace"
      data-qa="account-switch-workspace"
      label="Switch workspace"
      :options="workspaceOptions"
    />
    <UiButton data-qa="account-logout" variant="ghost" block @click="logout">
      <IconSignOut class="size-5" />
      Log out
    </UiButton>
  </div>
</template>
