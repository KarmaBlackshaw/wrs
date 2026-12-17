import type { TRoleRef } from "@wrs/contract/role";

import { listRoleOptions } from "@/services/role";
import type { TOption } from "@/types";

export const useRoleStore = defineStore("role", () => {
  const roles = ref<TRoleRef[]>([]);
  const isLoaded = ref(false);

  const options = computed<TOption[]>(() => roles.value.map(({ id, name }) => ({ value: id, label: name })));

  async function refresh() {
    const rows = await listRoleOptions();

    roles.value = rows;
    isLoaded.value = true;
  }

  async function load() {
    if (isLoaded.value) {
      return;
    }

    await refresh();
  }

  return { roles, options, isLoaded, load, refresh };
});
