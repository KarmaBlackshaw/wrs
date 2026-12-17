<script setup lang="ts">
import type { TRoleSummary } from "@wrs/contract/role";

import { IconIdentificationBadge } from "@/components";
import { listRoles } from "@/services/role";
import { OWNER_TABS, ROUTES, type TRowAction } from "@/types";

definePage({ meta: { title: "Roles", permissions: ["staff.view"] } });

const PAGE_SIZE = 20;

const authStore = useAuthStore();
const router = useRouter();
const { confirmAndDelete } = useDeleteRole();

const tabs = usePermittedTabs(OWNER_TABS.PEOPLE);
const canManageRoles = computed(() => authStore.hasPermission("staff.roles"));

const q = useRouteQuery("q", "");
const { page, resetPageOn, clampTo } = usePageQuery();

resetPageOn([q]);

const { data, isLoading, error, reload } = useResource(
  (signal) =>
    listRoles(
      {
        q: q.value || undefined,
        page: page.value,
        pageSize: PAGE_SIZE,
      },
      signal
    ),
  { watch: [q, page], debounce: 300 }
);

const columns = [
  { key: "name", label: "Name" },
  { key: "type", label: "Type" },
  { key: "permissionCount", label: "Permissions", align: "right" as const },
  { key: "employeeCount", label: "Employees", align: "right" as const },
];

function rowActions(role: TRoleSummary): TRowAction[] {
  if (role.isBuiltin || !canManageRoles.value) {
    return [];
  }

  return [
    { label: "Edit", onSelect: () => router.push(ROUTES.OWNER.PEOPLE.ROLES.EDIT(role.id)) },
    {
      label: "Delete",
      variant: "danger",
      onSelect: async () => {
        const isDeleted = await confirmAndDelete(role);

        if (isDeleted) {
          await reload();
        }
      },
    },
  ];
}

function openRole(role: TRoleSummary) {
  router.push(ROUTES.OWNER.PEOPLE.ROLES.DETAIL(role.id));
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiDataTable
      title="People"
      :icon="IconIdentificationBadge"
      :tabs="tabs"
      clickable
      :columns="columns"
      :rows="data?.items ?? []"
      :total="data?.total"
      :is-loading="isLoading"
      :error="error?.message"
      :row-key="(row) => row.id"
      :row-actions="canManageRoles ? rowActions : undefined"
      :row-label="(row) => row.name"
      @row-click="openRole"
      @retry="reload"
    >
      <template #actions>
        <UiSearchInput v-model="q" data-qa="roles-search" label="Search roles" />
        <UiButton v-if="canManageRoles" data-qa="roles-add" :to="ROUTES.OWNER.PEOPLE.ROLES.NEW">Add role</UiButton>
      </template>

      <template #cell-name="{ row }">
        <span :data-qa="`roles-row-${row.id}`">{{ row.name }}</span>
      </template>

      <template #cell-type="{ row }">
        <UiStatusPill :data-qa="`roles-type-${row.id}`" :tone="row.isBuiltin ? 'neutral' : 'info'">
          {{ row.isBuiltin ? "Built-in" : "Custom" }}
        </UiStatusPill>
      </template>

      <template #empty>
        <UiEmptyState data-qa="roles-empty" title="No roles match" />
      </template>

      <template #footer>
        <UiPagination v-if="data != null" v-model:page="page" :total="data.total" :page-size="PAGE_SIZE" @clamp="clampTo" />
      </template>
    </UiDataTable>
  </div>
</template>
