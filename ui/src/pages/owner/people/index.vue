<script setup lang="ts">
import type { TEmployee } from "@wrs/contract/employee";

import { IconIdentificationBadge } from "@/components";
import { FILTER_FIELDS_CLASS } from "@/constants/layout";
import { listEmployees } from "@/services/employee";
import { OWNER_TABS, ROUTES, type TOption, type TRowAction } from "@/types";

definePage({ meta: { title: "Employees", permissions: ["staff.view"] } });

type TActiveFilter = "active" | "inactive" | "all";

const PAGE_SIZE = 20;

const authStore = useAuthStore();
const router = useRouter();
const employeeStore = useEmployeeStore();
const roleStore = useRoleStore();

const tabs = usePermittedTabs(OWNER_TABS.PEOPLE);
const canAdd = computed(() => authStore.hasPermission("staff.manage") && authStore.hasPermission("staff.roles"));
const canManage = computed(() => authStore.hasPermission("staff.manage"));

const q = useRouteQuery("q", "");
const roleId = useRouteQuery("roleId", "", { mode: "push" });
const active = useRouteQuery<TActiveFilter>("active", "active", { mode: "push" });
const { page, resetPageOn, clampTo } = usePageQuery();

resetPageOn([q, roleId, active]);

onMounted(() => {
  if (authStore.hasPermission("staff.view")) {
    void roleStore.load();
  }
});

const { data, isLoading, error, reload } = useResource(
  (signal) =>
    listEmployees(
      {
        q: q.value || undefined,
        roleId: roleId.value || undefined,
        active: active.value,
        page: page.value,
        pageSize: PAGE_SIZE,
      },
      signal
    ),
  { watch: [q, roleId, active, page], debounce: 300 }
);

const columns = [
  { key: "name", label: "Name" },
  { key: "phone", label: "Phone" },
  { key: "role", label: "Role" },
  { key: "status", label: "Status" },
];

const roleOptions = computed<TOption<string>[]>(() => [{ value: "", label: "All roles" }, ...roleStore.options]);

const roleLabel = computed(() => {
  if (!roleId.value) {
    return undefined;
  }

  return roleStore.options.find((option) => option.value === roleId.value)?.label;
});

const activeOptions: TOption<TActiveFilter>[] = [
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
  { value: "all", label: "All" },
];

const addOpen = ref(false);
const editing = ref<TEmployee>();
const resettingPassword = ref<TEmployee>();

function rowActions(employee: TEmployee): TRowAction[] {
  if (!canManage.value) {
    return [];
  }

  return [
    { label: "Edit", onSelect: () => (editing.value = employee) },
    { label: "Reset password", onSelect: () => (resettingPassword.value = employee) },
  ];
}

async function onSaved() {
  await Promise.all([reload(), employeeStore.refresh()]);
}

function openEmployee(employee: TEmployee) {
  router.push(ROUTES.OWNER.PEOPLE.EMPLOYEE(employee.id));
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
      :row-actions="canManage ? rowActions : undefined"
      :row-label="fullName"
      @row-click="openEmployee"
      @retry="reload"
    >
      <template #actions>
        <UiSearchInput v-model="q" label="Search employees" />
        <UiButton v-if="canAdd" data-qa="owner-people-add" @click="addOpen = true">Add employee</UiButton>
      </template>
      <template #filters>
        <div :class="FILTER_FIELDS_CLASS">
          <UiFilterChip label="Role" :value="roleLabel" @clear="roleId = ''">
            <UiSelect v-model="roleId" data-qa="owner-people-filter-role" label="Role" :options="roleOptions" />
          </UiFilterChip>
          <UiSegmentedControl v-model="active" class="col-span-2 sm:w-auto" :options="activeOptions" />
        </div>
      </template>
      <template #cell-name="{ row }">{{ fullName(row) }}</template>
      <template #cell-phone="{ row }">{{ row.phone ?? "—" }}</template>
      <template #cell-role="{ row }">
        <UiStatusPill tone="info">{{ row.role.name }}</UiStatusPill>
      </template>
      <template #cell-status="{ row }">
        <UiStatusPill :tone="row.active ? 'ok' : 'neutral'">{{ row.active ? "Active" : "Inactive" }}</UiStatusPill>
      </template>
      <template #empty>
        <UiEmptyState title="No employees match" />
      </template>
      <template #footer>
        <UiPagination v-if="data != null" v-model:page="page" :total="data.total" :page-size="PAGE_SIZE" @clamp="clampTo" />
      </template>
    </UiDataTable>

    <EmployeeAddSheet v-if="canAdd" v-model:open="addOpen" @submit="onSaved" />
    <EmployeeEditSheet v-if="canManage" v-model:employee="editing" @submit="onSaved" />
    <EmployeePasswordSheet v-if="canManage" v-model:employee="resettingPassword" />
  </div>
</template>
