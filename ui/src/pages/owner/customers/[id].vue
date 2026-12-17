<script setup lang="ts">
import type { TCustomer } from "@wrs/contract/customer";

import { approveCustomer, getCustomer, setCustomerDepositWaiver } from "@/services/customer";
import { ACTION_GRID_CLASS } from "@/constants/layout";
import { ROUTES } from "@/types";

definePage({ meta: { title: "Customer", permissions: ["sales.customers_view"] } });

const authStore = useAuthStore();
const route = useRoute("/owner/customers/[id]");
const toast = useToast();
const confirmDialog = useConfirm();

const canManageCustomers = computed(() => authStore.hasPermission("sales.customers_manage"));
const canViewTrips = computed(() => authStore.hasPermission("trips.view", "trips.dispatch", "trips.drive"));
const canViewReceivables = computed(() => authStore.hasPermission("receivables.view"));
const canViewInventory = computed(() => authStore.hasPermission("inventory.view"));

const { data: customer, error, reload } = useResource((signal) => getCustomer(route.params.id, signal), { watch: () => route.params.id });
const approveAction = useAction(approveCustomer);
const waiverAction = useAction(setCustomerDepositWaiver);

const isNotFound = computed(() => error.value?.code === "not_found");
const ownershipKey = ref(0);

const backTo = ref<string>(ROUTES.OWNER.CUSTOMERS.INDEX);

watch(
  () => route.params.id,
  () => {
    const { back } = window.history.state;
    const isFromList = typeof back === "string" && (back === ROUTES.OWNER.CUSTOMERS.INDEX || back.startsWith(`${ROUTES.OWNER.CUSTOMERS.INDEX}?`));

    backTo.value = isFromList ? back : ROUTES.OWNER.CUSTOMERS.INDEX;
  },
  { immediate: true }
);

const customerName = computed(() => (customer.value != null ? fullName(customer.value) : ""));

const headerSubtitle = computed(() =>
  customer.value != null ? `${customer.value.phone} · ${customer.value.address} · ${customer.value.riderName ?? "Open"}` : ""
);
const creditTone = computed(() => (customer.value != null && customer.value.creditBalance > 0 ? "warn" : "default"));
const dueTone = computed(() => (customer.value?.dueStatus === "overdue" ? "danger" : "default"));

const creditText = computed(() => {
  if (customer.value == null || !customer.value.creditEnabled) {
    return "Not enabled";
  }

  const { creditLimit } = customer.value;

  return creditLimit != null ? `Enabled, limit ${formatMoney(creditLimit)}` : "Enabled";
});

const editTarget = ref<TCustomer>();
const creditTarget = ref<TCustomer>();
const releaseTarget = ref<TCustomer>();

async function refresh() {
  ownershipKey.value++;
  await reload();
}

function openEdit() {
  editTarget.value = customer.value;
}

function openCredit() {
  creditTarget.value = customer.value;
}

function openRelease() {
  releaseTarget.value = customer.value;
}

async function approve() {
  if (customer.value == null) {
    return;
  }

  const isConfirmed = await confirmDialog.confirm({ title: "Approve customer", message: `Approve ${customerName.value}?` });

  if (!isConfirmed) {
    return;
  }

  const approved = await approveAction.run(customer.value.id);

  if (approved == null) {
    return;
  }

  toast.show("Customer approved");
  await refresh();
}

async function toggleWaive() {
  if (customer.value == null) {
    return;
  }

  const { id, depositWaived } = customer.value;

  const isConfirmed = await confirmDialog.confirm({
    title: "Deposit waiver",
    message: depositWaived ? "Stop waiving deposits for this customer?" : "Waive deposits for this customer going forward?",
  });

  if (!isConfirmed) {
    return;
  }

  const updated = await waiverAction.run({ id, body: { waived: !depositWaived } });

  if (updated == null) {
    return;
  }

  toast.show("Deposit waiver saved");
  await reload();
}
</script>

<template>
  <UiEmptyState v-if="isNotFound" title="Customer not found">
    <template #action>
      <UiButton :to="backTo" variant="secondary">Back to customers</UiButton>
    </template>
  </UiEmptyState>
  <UiEmptyState v-else-if="error != null" title="Couldn't load" :description="error.message">
    <template #action>
      <UiButton variant="secondary" @click="reload">Retry</UiButton>
    </template>
  </UiEmptyState>
  <div v-else-if="customer != null" class="flex flex-col gap-4">
    <UiPageHeader :title="customerName" :subtitle="headerSubtitle" :back="backTo">
      <template v-if="canManageCustomers" #actions>
        <div :class="ACTION_GRID_CLASS">
          <UiButton variant="secondary" data-qa="owner-customer-release" @click="openRelease">Release or reassign</UiButton>
          <UiButton variant="secondary" data-qa="owner-customer-edit" @click="openEdit">Edit</UiButton>
        </div>
      </template>
    </UiPageHeader>

    <UiCard v-if="customer.status === 'pending'" title="Pending approval">
      <template v-if="canManageCustomers" #actions>
        <UiButton data-qa="customer-approve" size="md" :loading="approveAction.isRunning.value" @click="approve">Approve</UiButton>
      </template>
      <p class="text-base text-zinc-700">Review the details, edit if needed, then approve.</p>
    </UiCard>

    <div data-qa="owner-customer-stats" class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <UiStatCard data-qa="customer-containers-held" label="Containers held">{{ customer.containersHeld }}</UiStatCard>
      <UiStatCard data-qa="customer-deposit-on-file" label="Deposit on file">
        <UiMoneyText :centavos="customer.depositOnFile" size="lg" />
      </UiStatCard>
      <UiStatCard data-qa="customer-credit-balance" label="Credit balance" :tone="creditTone">
        <UiMoneyText :centavos="customer.creditBalance" size="lg" />
        <template v-if="customer.creditEnabled && customer.agingBucket != null">
          <span class="ml-2 text-sm font-normal"
            ><UiStatusPill :tone="AGING_TONE[customer.agingBucket]">{{ AGING_LABEL[customer.agingBucket] }}</UiStatusPill></span
          >
        </template>
      </UiStatCard>
      <UiStatCard data-qa="customer-next-due" label="Next due" :tone="dueTone">{{
        customer.nextDueOn != null ? formatDate(customer.nextDueOn) : "Not set"
      }}</UiStatCard>
    </div>

    <UiCard title="Credit and deposit">
      <div class="flex flex-col gap-1 text-base text-zinc-700">
        <p data-qa="customer-credit-text">Credit: {{ creditText }}</p>
        <p data-qa="customer-deposit-text">Deposit: {{ customer.depositWaived ? "Waived" : "Charged per borrowed container" }}</p>
      </div>
      <div v-if="canManageCustomers" class="mt-3 flex flex-wrap gap-2">
        <UiButton data-qa="customer-credit-open" variant="secondary" size="md" @click="openCredit">{{
          customer.creditEnabled ? "Change credit limit" : "Enable credit"
        }}</UiButton>
        <UiButton data-qa="customer-waive-toggle" variant="secondary" size="md" :loading="waiverAction.isRunning.value" @click="toggleWaive">{{
          customer.depositWaived ? "Un-waive deposit" : "Waive deposit"
        }}</UiButton>
      </div>
    </UiCard>

    <CustomerPricingCard :customer-id="customer.id" />

    <UiCard title="Attachments">
      <AttachmentPanel record-type="customer" :record-id="customer.id" />
    </UiCard>

    <CustomerHistoryDeliveries v-if="canViewTrips" :customer-id="customer.id" />
    <CustomerHistoryPayments v-if="canViewReceivables" :customer-id="customer.id" />
    <CustomerHistoryDeposits v-if="canViewReceivables" :customer-id="customer.id" />
    <CustomerHistoryMovements v-if="canViewInventory" :customer-id="customer.id" />

    <CustomerHistoryOwnership :key="ownershipKey" :customer-id="customer.id" />

    <CustomerEditSheet v-if="canManageCustomers" v-model:customer="editTarget" @submit="refresh" />
    <CustomerCreditSheet v-if="canManageCustomers" v-model:customer="creditTarget" @submit="refresh" />
    <CustomerReleaseSheet v-if="canManageCustomers" v-model:customer="releaseTarget" @submit="refresh" />
  </div>
</template>
