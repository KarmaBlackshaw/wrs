import type { TErrorCode } from "@wrs/contract/common";

import { ApiError, QueuedError } from "@/lib/api/apiError";

export function useAction<A extends unknown[], R>(fn: (...args: A) => Promise<R>, options: { inline?: TErrorCode[]; onQueued?: (...args: A) => void } = {}) {
  const toast = useToast();
  const isRunning = ref(false);
  const error = shallowRef<ApiError>();
  const isQueued = ref(false);

  async function run(...args: A) {
    if (isRunning.value) {
      return undefined;
    }

    isRunning.value = true;
    error.value = undefined;
    isQueued.value = false;

    try {
      return await fn(...args);
    } catch (caught) {
      if (caught instanceof QueuedError) {
        isQueued.value = true;
        toast.show(caught.message, "info");
        options.onQueued?.(...args);

        return undefined;
      }

      if (!(caught instanceof ApiError)) {
        throw caught;
      }

      error.value = caught;

      const isInline = options.inline?.some((code) => code === caught.code) ?? false;

      if (!isInline) {
        toast.show(caught.message, "error");
      }

      return undefined;
    } finally {
      isRunning.value = false;
    }
  }

  function reset() {
    error.value = undefined;
  }

  return { run, reset, isRunning: readonly(isRunning), isQueued: readonly(isQueued), error: shallowReadonly(error) };
}
