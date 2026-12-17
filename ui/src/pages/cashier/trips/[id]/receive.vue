<script setup lang="ts">
import { getTrip, receiveTrip } from "@/services/trip";
import { ROUTES } from "@/types";

definePage({ meta: { title: "Receive return", permissions: ["trips.dispatch"] } });

const route = useRoute<"/cashier/trips/[id]/receive">();
const router = useRouter();
const toast = useToast();

const tripId = route.params.id;

const { data: trip, isLoading, error: loadError, reload } = useResource((signal) => getTrip(tripId, signal));
const { run, isRunning, isQueued, error } = useAction(receiveTrip, { inline: ["trip.not_returning", "drawer.not_open"] });

const counted = ref<Record<string, { full: number; empty: number }>>({});
const cashAmount = ref(0);

watch(trip, (value) => {
  if (value == null) {
    return;
  }

  counted.value = Object.fromEntries(
    value.lines.map((line) => [line.productId, { full: line.returnedFull ?? line.expectedFull, empty: line.returnedEmpty ?? line.emptiesCollected }])
  );
});

const isReceivable = computed(() => trip.value?.status === "returning");
const isDrawerClosed = computed(() => error.value?.code === "drawer.not_open");

function setFull(productId: string, qty: number) {
  const entry = counted.value[productId];

  if (entry) {
    entry.full = qty;
  }
}

function setEmpty(productId: string, qty: number) {
  const entry = counted.value[productId];

  if (entry) {
    entry.empty = qty;
  }
}

async function submit() {
  if (trip.value == null) {
    return;
  }

  const lines = trip.value.lines.map(({ productId }) => ({
    productId,
    returnedFull: counted.value[productId]?.full ?? 0,
    returnedEmpty: counted.value[productId]?.empty ?? 0,
  }));

  await run(tripId, { lines, cashRemitted: cashAmount.value });

  if (error.value != null) {
    return;
  }

  if (!isQueued.value) {
    toast.show("Saved");
  }

  router.push(ROUTES.CASHIER.TRIPS.INDEX);
}
</script>

<template>
  <UiEmptyState v-if="loadError != null" data-qa="trip-receive-error" class="mx-auto w-full max-w-xl" title="Couldn't load" :description="loadError.message">
    <template #action>
      <UiButton data-qa="trip-receive-retry" variant="secondary" @click="reload">Retry</UiButton>
    </template>
  </UiEmptyState>

  <div v-else-if="trip != null" class="mx-auto flex w-full max-w-xl flex-col gap-4">
    <UiPageHeader title="Receive return" :subtitle="`Loaded ${formatDateTime(trip.loadedAt)}`" :back="ROUTES.CASHIER.TRIPS.INDEX">
      <template #actions>
        <UiStatusPill data-qa="trip-receive-status" :tone="TRIP_STATUS_TONE[trip.status]">{{ TRIP_STATUS_LABEL[trip.status] }}</UiStatusPill>
        <UiButton v-if="isReceivable" data-qa="trip-receive-submit" :loading="isRunning" @click="submit">Submit return</UiButton>
      </template>
    </UiPageHeader>

    <UiEmptyState
      v-if="!isReceivable"
      data-qa="trip-receive-not-ready"
      title="Not ready to receive"
      description="Only trips the rider has ended can be received."
    >
      <template #action>
        <UiButton :to="ROUTES.CASHIER.TRIPS.INDEX">Back to trips</UiButton>
      </template>
    </UiEmptyState>

    <template v-else>
      <UiCard v-for="line in trip.lines" :key="line.productId" :data-qa="`trip-receive-line-${line.productId}`" :title="line.productName">
        <p class="text-sm text-zinc-500">Loaded {{ line.loaded }}, expected {{ line.expectedFull }} full, {{ line.emptiesCollected }} empty</p>
        <div class="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <UiStepper
            :data-qa="`trip-receive-full-${line.productId}`"
            label="Full returned"
            :model-value="counted[line.productId]?.full ?? 0"
            :min="0"
            :max="line.loaded"
            @update:model-value="(value) => setFull(line.productId, value)"
          />
          <UiStepper
            :data-qa="`trip-receive-empty-${line.productId}`"
            label="Empties returned"
            :model-value="counted[line.productId]?.empty ?? 0"
            :min="0"
            :max="line.loaded"
            @update:model-value="(value) => setEmpty(line.productId, value)"
          />
        </div>
      </UiCard>

      <UiCard title="Cash">
        <p class="text-sm text-zinc-500">Expected <UiMoneyText data-qa="trip-receive-expected-cash" :centavos="trip.expectedCash" size="sm" /></p>
        <UiMoneyPad v-model="cashAmount" data-qa="trip-receive-pad" class="mt-2" :suggestion="trip.expectedCash" />
      </UiCard>

      <p v-if="error != null" data-qa="trip-receive-alert" role="alert" class="text-sm text-red-700">
        {{ error.message }}
        <RouterLink v-if="isDrawerClosed" data-qa="trip-receive-open-drawer" :to="ROUTES.CASHIER.INDEX" class="underline">Open the drawer</RouterLink>
      </p>
    </template>
  </div>

  <UiPageHeader v-else-if="isLoading" class="mx-auto w-full max-w-xl" title="Receive return" :back="ROUTES.CASHIER.TRIPS.INDEX" />
</template>
