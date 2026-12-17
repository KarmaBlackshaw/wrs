<script setup lang="ts">
import { getRole } from "@/services/role";
import { ROUTES } from "@/types";

definePage({ meta: { title: "Role", permissions: ["staff.view"] } });

const route = useRoute("/owner/people/roles/[id]/");
const router = useRouter();
const authStore = useAuthStore();
const { confirmAndDelete, isDeleting } = useDeleteRole();

const { data: role, isLoading, error, reload } = useResource((signal) => getRole(route.params.id, signal), { watch: () => route.params.id });

const isNotFound = computed(() => error.value?.code === "not_found");
const canEdit = computed(() => role.value != null && !role.value.isBuiltin && authStore.hasPermission("staff.roles"));

async function onDelete() {
  if (role.value == null) {
    return;
  }

  const isDeleted = await confirmAndDelete(role.value);

  if (isDeleted) {
    router.replace(ROUTES.OWNER.PEOPLE.ROLES.INDEX);
  }
}
</script>

<template>
  <UiEmptyState v-if="isNotFound" data-qa="role-detail-empty" title="Role not found" description="It may have been removed.">
    <template #action>
      <UiButton :to="ROUTES.OWNER.PEOPLE.ROLES.INDEX">Back to roles</UiButton>
    </template>
  </UiEmptyState>

  <UiEmptyState v-else-if="error != null" title="Couldn't load" :description="error.message">
    <template #action>
      <UiButton variant="secondary" @click="reload">Retry</UiButton>
    </template>
  </UiEmptyState>

  <div v-else-if="role != null" class="flex flex-col gap-4">
    <UiPageHeader data-qa="role-detail-name" :title="role.name" :back="ROUTES.OWNER.PEOPLE.ROLES.INDEX">
      <template #actions>
        <UiStatusPill data-qa="role-detail-type" :tone="role.isBuiltin ? 'neutral' : 'info'">
          {{ role.isBuiltin ? "Built-in" : "Custom" }}
        </UiStatusPill>
        <UiButton v-if="canEdit" data-qa="role-detail-edit" size="md" variant="secondary" :to="ROUTES.OWNER.PEOPLE.ROLES.EDIT(role.id)"> Edit role </UiButton>
        <UiButton v-if="canEdit" data-qa="roles-delete" size="md" variant="danger" :loading="isDeleting" @click="onDelete"> Delete role </UiButton>
      </template>
    </UiPageHeader>

    <div class="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
      <UiCard data-qa="role-detail-permissions" title="Permissions">
        <template v-if="canEdit" #actions>
          <UiButton size="sm" variant="secondary" :to="`${ROUTES.OWNER.PEOPLE.ROLES.EDIT(role.id)}?step=permissions`">Edit permissions</UiButton>
        </template>
        <PermissionSummary :permissions="role.permissions" />
      </UiCard>

      <UiCard title="Employees">
        <div class="flex flex-col gap-3">
          <p data-qa="role-detail-employees" class="text-sm text-zinc-700">
            {{ role.employeeCount }} {{ role.employeeCount === 1 ? "employee" : "employees" }}
          </p>
          <RouterLink :to="`${ROUTES.OWNER.PEOPLE.INDEX}?roleId=${role.id}`" class="text-sm font-medium text-brand-700 hover:text-brand-800 hover:underline">
            View employees
          </RouterLink>
        </div>
      </UiCard>
    </div>
  </div>

  <div v-else-if="isLoading" class="flex flex-col gap-4">
    <div class="h-9 w-48 animate-pulse rounded-lg bg-zinc-200 motion-reduce:animate-none"></div>
    <div class="h-48 animate-pulse rounded-xl bg-zinc-200 motion-reduce:animate-none"></div>
  </div>
</template>
