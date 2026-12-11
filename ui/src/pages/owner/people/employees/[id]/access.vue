<script setup lang="ts">
import type { TPermission } from "@wrs/contract/permission";

import { getEmployeeAccess, setEmployeeAccess } from "@/services/employee";
import { getRole } from "@/services/role";
import { ROUTES } from "@/types";

definePage({ meta: { layout: "Focus", title: "Manage access", permissions: ["staff.roles"] } });

const STEPS = [
  { key: "role", label: "Role" },
  { key: "permissions", label: "Permissions" },
] as const;

const route = useRoute("/owner/people/employees/[id]/access");
const router = useRouter();
const authStore = useAuthStore();
const roleStore = useRoleStore();
const toast = useToast();

const rawStep = useRouteQuery<string>("step", "role");

const step = computed({
  get: () => (STEPS.some((item) => item.key === rawStep.value) ? rawStep.value : "role"),
  set: (value: string) => {
    rawStep.value = STEPS.some((item) => item.key === value) ? value : "role";
  },
});

const {
  data: access,
  isLoading,
  error,
  reload,
} = useResource((signal) => getEmployeeAccess(route.params.id, signal), {
  watch: () => route.params.id,
});

const draft = reactive<{ roleId: string; permissions: TPermission[] }>({
  roleId: "",
  permissions: [],
});

const baseline = ref<TPermission[]>([]);
const baselineName = ref("");
const hasChangedRole = ref(false);
const isLoadingRole = ref(false);

const { run: runSave, isRunning: isSaving, error: saveError } = useAction(setEmployeeAccess, { inline: [] });

onMounted(() => {
  void roleStore.load();
});

watch(
  access,
  (next) => {
    if (next == null) {
      return;
    }

    draft.roleId = next.role.id;
    draft.permissions = [...next.permissions];
    baseline.value = [...next.rolePermissions];
    baselineName.value = next.role.name;
    hasChangedRole.value = false;
  },
  { immediate: true }
);

const isNotFound = computed(() => error.value?.code === "not_found");
const title = computed(() => (access.value != null ? `Manage access · ${access.value.employeeName}` : "Manage access"));
const canContinue = computed(() => draft.roleId.length > 0 && !isLoadingRole.value);

const selectedRoleId = computed({
  get: () => draft.roleId,
  set: (nextId: string | null | undefined) => {
    if (nextId == null || nextId === draft.roleId) {
      return;
    }

    void onRoleChange(nextId);
  },
});

async function onRoleChange(nextId: string) {
  isLoadingRole.value = true;

  try {
    const roleDetail = await getRole(nextId);

    draft.roleId = roleDetail.id;
    draft.permissions = [...roleDetail.permissions];
    baseline.value = [...roleDetail.permissions];
    baselineName.value = roleDetail.name;
    hasChangedRole.value = true;
  } catch (caught) {
    console.error(caught);
    toast.show("Couldn't load role permissions.", "error");
  } finally {
    isLoadingRole.value = false;
  }
}

const previewAdded = computed(() => {
  const baseSet = new Set(baseline.value);

  return draft.permissions.filter((code) => !baseSet.has(code));
});

const previewRemoved = computed(() => {
  const draftSet = new Set(draft.permissions);

  return baseline.value.filter((code) => !draftSet.has(code));
});

async function save() {
  if (draft.roleId.length === 0) {
    step.value = "role";

    return;
  }

  const saved = await runSave(route.params.id, { roleId: draft.roleId, permissions: [...draft.permissions] });

  if (saveError.value != null || saved == null) {
    return;
  }

  draft.roleId = saved.role.id;
  draft.permissions = [...saved.permissions];
  baseline.value = [...saved.rolePermissions];
  baselineName.value = saved.role.name;
  hasChangedRole.value = false;

  if (route.params.id === authStore.me?.id) {
    await authStore.fetchMe();
  }

  toast.show("Saved");
  router.replace(ROUTES.OWNER.PEOPLE.EMPLOYEE(route.params.id));
}

function cancel() {
  router.push(ROUTES.OWNER.PEOPLE.EMPLOYEE(route.params.id));
}
</script>

<template>
  <div v-if="isNotFound" class="mx-auto max-w-xl px-4 py-12 sm:px-6">
    <UiEmptyState data-qa="access-empty" title="Employee not found" description="It may have been removed.">
      <template #action>
        <UiButton :to="ROUTES.OWNER.PEOPLE.INDEX">Back to employees</UiButton>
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

  <UiWizard
    v-else-if="access != null"
    v-model:step="step"
    :title="title"
    :steps="STEPS"
    :is-saving="isSaving"
    :can-continue="canContinue"
    @cancel="cancel"
    @save="save"
  >
    <template #role>
      <UiCard>
        <div class="flex max-w-md flex-col gap-3">
          <UiSelect v-model="selectedRoleId" data-qa="access-role-select" label="Role" :options="roleStore.options" />
          <p v-if="hasChangedRole" data-qa="access-role-reset-note" class="text-sm text-amber-700">Changing the role resets this person's extra permissions.</p>
        </div>
      </UiCard>
    </template>

    <template #permissions>
      <PermissionPicker v-model="draft.permissions" :baseline="baseline" :baseline-name="baselineName" />
    </template>

    <template #aside>
      <UiCard title="Changes from role">
        <p v-if="previewAdded.length === 0 && previewRemoved.length === 0" data-qa="access-changes-empty" class="text-sm text-zinc-500">No changes</p>
        <div v-else class="flex flex-col gap-4">
          <div v-if="previewAdded.length > 0" class="flex flex-col gap-1.5">
            <p class="text-xs font-medium tracking-wide text-emerald-700 uppercase">Added ({{ previewAdded.length }})</p>
            <ul data-qa="access-changes-added" class="flex flex-col gap-1 text-sm text-zinc-700">
              <li v-for="code in previewAdded" :key="code">{{ PERMISSION_LABEL[code] }}</li>
            </ul>
          </div>
          <div v-if="previewRemoved.length > 0" class="flex flex-col gap-1.5">
            <p class="text-xs font-medium tracking-wide text-red-700 uppercase">Removed ({{ previewRemoved.length }})</p>
            <ul data-qa="access-changes-removed" class="flex flex-col gap-1 text-sm text-zinc-700">
              <li v-for="code in previewRemoved" :key="code">{{ PERMISSION_LABEL[code] }}</li>
            </ul>
          </div>
        </div>
      </UiCard>
    </template>
  </UiWizard>

  <div v-else-if="isLoading" class="mx-auto flex max-w-5xl flex-col gap-4 px-4 py-8 sm:px-6">
    <div class="h-10 w-56 animate-pulse rounded-lg bg-zinc-200 motion-reduce:animate-none"></div>
    <div class="h-40 animate-pulse rounded-xl bg-zinc-200 motion-reduce:animate-none"></div>
  </div>
</template>
