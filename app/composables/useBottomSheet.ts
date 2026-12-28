interface BottomSheetOptions {
  defaultHeight: number;
  minHeight: number;
  maxHeight: number;
  snapPoints: number[];
}

/** Binnen deze afstand (in procentpunten) springt het paneel naar een vaste hoogte. */
const SNAP_DISTANCE = 10;

/** Pas vanaf zoveel pixels is een beweging slepen en geen tik. */
const DRAG_START_PX = 5;

/** Het onderpaneel op mobiel; alle hoogtes zijn percentages van het scherm. */
export function useBottomSheet({
  defaultHeight,
  minHeight,
  maxHeight,
  snapPoints,
}: BottomSheetOptions) {
  const sheetHeight = ref(defaultHeight);
  let startY = 0;
  let startHeight = 0;
  const isDragging = ref(false);
  const sheetContentRef = ref<HTMLElement | null>(null);

  const { selectedId } = storeToRefs(useSelectedIssue());
  const { mobile } = useVDisplay();

  // Scroll to top when selected issue changes in mobile mode
  watch(selectedId, async () => {
    await nextTick();
    if (mobile.value) {
      sheetContentRef.value?.scrollTo({ top: 0, behavior: "smooth" });
    }
  });

  // De greep houdt de aanwijzer vast, zodat het slepen doorgaat buiten de greep.
  function startDrag(event: PointerEvent) {
    if (!event.isPrimary || event.button !== 0) return;
    (event.currentTarget as Element).setPointerCapture(event.pointerId);
    startY = event.clientY;
    startHeight = sheetHeight.value;
  }

  function onDrag(event: PointerEvent) {
    const handle = event.currentTarget as Element;
    // Een tweede vinger wordt door de browser ook vastgehouden.
    if (!event.isPrimary || !handle.hasPointerCapture(event.pointerId)) return;
    const deltaY = startY - event.clientY;
    if (Math.abs(deltaY) >= DRAG_START_PX) isDragging.value = true;
    if (!isDragging.value) return;
    setHeight(startHeight + (deltaY / window.innerHeight) * 100);
  }

  function endDrag(event: PointerEvent) {
    if (!event.isPrimary || !isDragging.value) return;
    // Na het slepen met de muis volgt nog een klik; die telt niet als tik.
    setTimeout(() => (isDragging.value = false));
    const distanceTo = (height: number) => Math.abs(sheetHeight.value - height);
    const closest = snapPoints.reduce((a, b) =>
      distanceTo(b) < distanceTo(a) ? b : a,
    );
    if (distanceTo(closest) <= SNAP_DISTANCE) sheetHeight.value = closest;
  }

  function setHeight(height: number) {
    sheetHeight.value = Math.min(Math.max(height, minHeight), maxHeight);
  }

  return {
    sheetHeight,
    sheetContentRef,
    isDragging,
    startDrag,
    onDrag,
    endDrag,
    setHeight,
  };
}
