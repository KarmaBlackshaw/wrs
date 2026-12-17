<script setup lang="ts">
import type { TPermission } from "@wrs/contract/permission";
import type { TRoleDetail } from "@wrs/contract/role";

import { createRole, updateRole } from "@/services/role";

const { role } = defineProps<{
  role?: TRoleDetail;
}>();

const emit = defineEmits<{
  saved: [role: TRoleDetail];
  cancel: [];
}>();

const STEPS = [
  { key: "details", label: "Details" },
  { key: "permissions", label: "Permissions" },
] as const;

const roleStore = useRoleStore();
const authStore = useAuthStore();
const toast = useToast();

const rawStep = useRouteQuery<string>("step", "details");

const step = computed({
  get: () => (STEPS.some((item) => item.key === rawStep.value) ? rawStep.value : "details"),
  set: (value: string) => {
    rawStep.value = STEPS.some((item) => item.key === value) ? value : "details";
  },
});

const draft = reactive<{ name: string; permissions: TPermission[] }>({
  name: "",
  permissions: [],
});

const { run, reset, isRunning, error } = useAction(
  (body: { name: string; permissions: TPermission[] }) => (role != null ? updateRole(role.id, body) : createRole(body)),
  { inline: ["validation", "role.duplicate_name"] }
);

watch(
  () => role,
  (next) => {
    draft.name = next?.name ?? "";
    draft.permissions = next != null ? [...next.permissions] : [];
    reset();
  },
  { immediate: true }
);

watch(
  () => draft.name,
  () => {
    if (error.value != null) {
      reset();
    }
  }
);

const title = computed(() => (role != null ? "Edit role" : "New role"));
const canContinue = computed(() => draft.name.trim().length > 0);

const nameError = computed(() => {
  if (error.value == null) {
    return undefined;
  }

  if (error.value.code === "validation" || error.value.code === "role.duplicate_name") {
    return error.value.message;
  }

  return undefined;
});

async function save() {
  const trimmedName = draft.name.trim();

  if (trimmedName.length === 0) {
    step.value = "details";

    return;
  }

  const saved = await run({ name: trimmedName, permissions: [...draft.permissions] });

  if (error.value != null) {
    if (error.value.code === "validation" || error.value.code === "role.duplicate_name") {
      step.value = "details";
    }

    return;
  }

  if (saved == null) {
    return;
  }

  await roleStore.refresh();
  await authStore.fetchMe();
  toast.show("Saved");
  emit("saved", saved);
}
</script>

<template>
  <UiWizard v-model:step="step" :title="title" :steps="STEPS" :is-saving="isRunning" :can-continue="canContinue" @cancel="emit('cancel')" @save="save">
    <template #details>
      <UiCard>
        <div class="flex max-w-md flex-col gap-1.5">
          <UiField v-model="draft.name" data-qa="roles-name-input" label="Role name" maxlength="60" />
          <p v-if="nameError" data-qa="role-editor-name-error" class="text-sm text-red-700">{{ nameError }}</p>
        </div>
      </UiCard>
    </template>

    <template #permissions>
      <PermissionPicker v-model="draft.permissions" />
    </template>
  </UiWizard>
</template>
