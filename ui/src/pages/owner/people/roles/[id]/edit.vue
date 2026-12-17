<script setup lang="ts">
import type { TRoleDetail } from "@wrs/contract/role";

import { getRole } from "@/services/role";
import { ROUTES } from "@/types";

definePage({ meta: { layout: "Focus", title: "Edit role", permissions: ["staff.roles"] } });

const route = useRoute("/owner/people/roles/[id]/edit");
const router = useRouter();

const { data: role, isLoading, error, reload } = useResource((signal) => getRole(route.params.id, signal), { watch: () => route.params.id });

const isNotFound = computed(() => error.value?.code === "not_found");

function onSaved(saved: TRoleDetail) {
  router.replace(ROUTES.OWNER.PEOPLE.ROLES.DETAIL(saved.id));
}

function onCancel() {
  router.push(ROUTES.OWNER.PEOPLE.ROLES.DETAIL(route.params.id));
}
</script>

<template>
  <div v-if="isNotFound" class="mx-auto max-w-xl px-4 py-12 sm:px-6">
    <UiEmptyState data-qa="role-editor-empty" title="Role not found" description="It may have been removed.">
      <template #action>
        <UiButton :to="ROUTES.OWNER.PEOPLE.ROLES.INDEX">Back</UiButton>
      </template>
    </UiEmptyState>
  </div>

  <div v-else-if="error != null" class="mx-auto max-w-xl px-4 py-12 sm:px-6">
    <UiEmptyState title="Couldn't load" :description="error.message">
      <template #action>
        <UiButton variant="secondary" @click="reload">Retry</UiButton>
      </template>
    </UiEmptyState>
  </div>

  <div v-else-if="role != null && role.isBuiltin" class="mx-auto max-w-xl px-4 py-12 sm:px-6">
    <UiEmptyState data-qa="role-editor-empty" title="Built-in roles can't be changed">
      <template #action>
        <UiButton :to="ROUTES.OWNER.PEOPLE.ROLES.DETAIL(role.id)">Back</UiButton>
      </template>
    </UiEmptyState>
  </div>

  <RoleEditor v-else-if="role != null" :role="role" @saved="onSaved" @cancel="onCancel" />

  <div v-else-if="isLoading" class="mx-auto flex max-w-5xl flex-col gap-4 px-4 py-8 sm:px-6">
    <div class="h-10 w-48 animate-pulse rounded-lg bg-zinc-200 motion-reduce:animate-none"></div>
    <div class="h-32 animate-pulse rounded-xl bg-zinc-200 motion-reduce:animate-none"></div>
  </div>
</template>
