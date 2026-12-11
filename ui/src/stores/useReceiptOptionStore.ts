import type { TReceiptOptions } from "@wrs/contract/receipt";

import { listReceiptOptions } from "@/services/receiptOption";

export const useReceiptOptionStore = defineStore("receiptOption", () => {
  const options = ref<TReceiptOptions>({ businesses: [], categories: [], tags: [] });
  const isLoaded = ref(false);

  const businessOptions = computed(() => options.value.businesses.map(({ id, name }) => ({ value: id, label: name })));
  const tagOptions = computed(() => options.value.tags.map(({ id, name }) => ({ value: id, label: name })));

  const categoryOptions = computed(() =>
    options.value.categories.flatMap(({ id, name, children }) => [
      { value: id, label: name },
      ...children.map((child) => ({ value: child.id, label: `${name} › ${child.name}` })),
    ])
  );

  async function reload() {
    options.value = await listReceiptOptions();
    isLoaded.value = true;
  }

  async function load() {
    if (isLoaded.value) {
      return;
    }

    await reload();
  }

  return { options, businessOptions, categoryOptions, tagOptions, load, reload };
});
