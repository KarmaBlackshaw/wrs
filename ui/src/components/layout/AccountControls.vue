<script setup lang="ts">
import { ROLE_HOME, ROLE_LABEL, ROUTES, type TRole } from "@/types";

const authStore = useAuthStore();
const router = useRouter();

const activeRole = computed({
  get: () => authStore.activeRole,
  set: (role: TRole | null) => {
    if (!role) {
      return;
    }

    authStore.switchRole(role);
    router.push(ROLE_HOME[role]);
  },
});

async function logout() {
  const isLoggedOut = await authStore.logout();

  if (isLoggedOut) {
    router.push(ROUTES.LOGIN);
  }
}

const roleOptions = computed(() => authStore.me?.roles.map((role) => ({ value: role, label: ROLE_LABEL[role] })) ?? []);
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiSelect
      v-if="authStore.me && authStore.me.roles.length > 1"
      v-model="activeRole"
      data-qa="account-switch-role"
      label="Switch role"
      :options="roleOptions"
    />
    <UiButton data-qa="account-logout" variant="ghost" block @click="logout">
      <IconSignOut class="size-5" />
      Log out
    </UiButton>
  </div>
</template>
