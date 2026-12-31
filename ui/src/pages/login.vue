<script setup lang="ts">
import type { TErrorCode } from "@wrs/contract/common";

import { ApiError } from "@/lib/api/apiError";
import { WORKSPACE_LABEL, type TWorkspace } from "@/types";

definePage({ meta: { layout: "Auth", title: "Log in" } });

const LOGIN_ERROR_MESSAGE: Partial<Record<TErrorCode | "network", string>> = {
  "auth.invalid_credentials": "Incorrect username or password",
  "auth.inactive": "This account is inactive",
};

const authStore = useAuthStore();
const route = useRoute();
const router = useRouter();

const username = ref("");
const password = ref("");
const errorMessage = ref<string>();
const isSubmitting = ref(false);
const isOnline = useOnline();
const roleHeading = useTemplateRef("roleHeading");

const isPickingWorkspace = computed(() => authStore.me != null && authStore.activeWorkspace == null && authStore.me.workspaces.length > 0);
const hasNoWorkspace = computed(() => authStore.me != null && authStore.me.workspaces.length === 0);
const title = computed(() => (isPickingWorkspace.value ? "Choose a workspace" : "Log in"));

const subtitle = computed(() => (isPickingWorkspace.value || hasNoWorkspace.value ? `Log in as ${authStore.meName}` : "Enter your username and password"));

watch(isPickingWorkspace, async (isPicking) => {
  if (!isPicking) {
    return;
  }

  await nextTick();
  roleHeading.value?.focus();
});

function goHome() {
  const redirect = route.query.redirect;

  router.push(typeof redirect === "string" && redirect.startsWith("/") ? redirect : authStore.homeRoute);
}

async function submit() {
  errorMessage.value = undefined;
  isSubmitting.value = true;

  try {
    await authStore.login({ username: username.value, password: password.value });
  } catch (caught) {
    if (!(caught instanceof ApiError)) {
      throw caught;
    }

    errorMessage.value = LOGIN_ERROR_MESSAGE[caught.code] ?? caught.message;

    return;
  } finally {
    isSubmitting.value = false;
  }

  if (authStore.activeWorkspace != null) {
    goHome();
  }
}

function pickWorkspace(workspace: TWorkspace) {
  authStore.switchWorkspace(workspace);
  goHome();
}

async function back() {
  const isLoggedOut = await authStore.logout({ isForced: true });

  if (!isLoggedOut) {
    return;
  }

  password.value = "";
}
</script>

<template>
  <div class="flex w-full max-w-sm flex-col gap-8">
    <div class="flex items-center">
      <span class="flex items-center gap-2 lg:invisible">
        <span class="grid size-9 place-items-center rounded-lg bg-brand-700 text-white">
          <IconDropFill class="size-5" />
        </span>
        <span class="text-lg font-semibold tracking-tight">WRS</span>
      </span>
    </div>

    <div class="flex flex-col gap-1">
      <h1 ref="roleHeading" data-qa="login-title" tabindex="-1" class="text-2xl font-semibold tracking-tight outline-none">{{ title }}</h1>
      <p class="text-sm text-zinc-500">{{ subtitle }}</p>
    </div>

    <form v-if="!isPickingWorkspace && !hasNoWorkspace" class="flex flex-col gap-4" @submit.prevent="submit">
      <UiField v-model="username" data-qa="login-username" label="Username" autocomplete="username" autocapitalize="none" spellcheck="false" />
      <UiField v-model="password" data-qa="login-password" label="Password" type="password" autocomplete="current-password" />
      <p v-if="!isOnline" data-qa="login-offline" role="status" class="text-sm text-amber-700">Connect to log in</p>
      <p v-if="errorMessage" data-qa="login-error" role="alert" class="text-sm text-red-700">{{ errorMessage }}</p>
      <UiButton data-qa="login-submit" type="submit" size="lg" block :loading="isSubmitting" :disabled="!isOnline">Log in</UiButton>
    </form>

    <div v-else-if="isPickingWorkspace && authStore.me" class="flex flex-col gap-3">
      <UiButton v-for="workspace in authStore.me.workspaces" :key="workspace" :data-qa="`login-workspace-${workspace}`" block @click="pickWorkspace(workspace)">
        {{ WORKSPACE_LABEL[workspace] }}
      </UiButton>
      <UiButton data-qa="login-back" variant="ghost" block @click="back">
        <IconArrowLeft class="size-5" />
        Back
      </UiButton>
    </div>

    <div v-else class="flex flex-col gap-4">
      <p data-qa="login-no-workspace" class="text-sm text-zinc-600">Your role doesn't open any screen yet. Ask the owner.</p>
      <UiButton data-qa="login-back" variant="ghost" block @click="back">
        <IconArrowLeft class="size-5" />
        Back
      </UiButton>
    </div>
  </div>
</template>
