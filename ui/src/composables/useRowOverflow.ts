import type { Ref, WatchSource } from "vue";

export function useRowOverflow(box: Readonly<Ref<HTMLElement | null>>, track: Readonly<Ref<HTMLElement | null>>, remeasureOn: WatchSource<unknown>) {
  const rowWidth = ref(0);
  const boxWidth = ref(0);
  const isOverflowing = computed(() => rowWidth.value > boxWidth.value);

  function measureRow() {
    if (track.value) {
      rowWidth.value = track.value.offsetWidth;
    }
  }

  useResizeObserver(box, () => {
    if (!box.value) {
      return;
    }

    const wasOverflowing = isOverflowing.value;
    boxWidth.value = box.value.clientWidth;

    if (!wasOverflowing && !isOverflowing.value) {
      measureRow();
    }
  });

  watch(remeasureOn, async () => {
    rowWidth.value = 0;
    await nextTick();
    measureRow();
  });

  return { isOverflowing };
}
