import type { Feature, Map as OLMap } from "ol";
import type { Point } from "ol/geom";
import type { Ref } from "vue";
import { easeOut } from "ol/easing";
import { useDebounceFn } from "@vueuse/core";
import { fromLonLat } from "ol/proj";
import { boundingExtent } from "ol/extent";
import {
  focusKey,
  resolveFocusTarget,
  type FocusInput,
  type FocusTarget,
} from "~/utils/mapFocusTarget";
import { transformBboxToOpenLayers } from "~/utils/getIssuesBbox";

/** Ruimte aan de rand die panelen bedekken: [boven, rechts, onder, links] in pixels. */
type Padding = [number, number, number, number];

/** Hoe lang de kaart erover doet om ergens heen te bewegen, in ms. */
const MOVE_DURATION = 1000;

// Hoe ver de kaart hoogstens inzoomt. Hoger is dichterbij.
/** Alle onderwerpen: bij een paar onderwerpen blijft de omgeving in beeld. */
const OVERVIEW_MAX_ZOOM = 13;
/** Eén punt: dichtbij genoeg om de straten te herkennen. */
const POINT_ZOOM = 15;
/** Een lijn, een vlak of de onderwerpen van een filter. */
const DEFAULT_MAX_ZOOM = 17;
/** Een cluster: vanaf 18 worden punten niet meer samengevoegd. */
const CLUSTER_MAX_ZOOM = 18;

function getMaxZoom(target: FocusTarget, currentZoom: number) {
  switch (target.type) {
    case "area":
      return undefined; // het gebied bepaalt zelf hoe ver
    case "overview":
      return OVERVIEW_MAX_ZOOM;
    case "issue":
      // Is de gebruiker al verder ingezoomd, zoom dan niet uit.
      return target.isPoint
        ? Math.max(currentZoom, POINT_ZOOM)
        : DEFAULT_MAX_ZOOM;
    case "filter":
      return DEFAULT_MAX_ZOOM;
  }
}

/**
 * Beweegt de kaart; dat gebeurt alleen hier. De URL (onderwerp, tag en
 * categorie) bepaalt waarheen, zie resolveFocusTarget.
 *
 * In het kort:
 * 1. Bij het openen: meteen het hele gebied (showStartView).
 * 2. Verandert het doel (target), dan beweegt de kaart erheen (moveToTarget).
 * 3. Veranderen de panelen of de kaartgrootte, dan past het doel opnieuw in beeld.
 *
 * Tijdens het bewerken van een onderwerp blijft de kaart staan; alleen een
 * andere kaartgrootte past het beeld dan nog aan.
 */
export function useMapFocus(
  mapRef: Ref<{ map?: OLMap } | null | undefined>,
  padding: Ref<Padding>,
  mapSize: Ref<[number, number]>,
) {
  const { issue, selectedId } = storeToRefs(useSelectedIssue());
  const { isLoaded } = storeToRefs(useIssues());
  const { selectedIssues } = useSelectedIssues();
  const { selectedTags } = storeToRefs(useTagFilters());
  const { visibleCategoryIds, isShowingAllCategories } =
    storeToRefs(useCategoryFilters());
  const { isEditing } = useIsEditing();
  const { bbox: areaBbox } = useCurrentArea();

  // ---------------------------------------------------------------------------
  // Wat deed de gebruiker het laatst: een onderwerp kiezen of het filter wijzigen?
  // ---------------------------------------------------------------------------

  const prefer = ref<FocusInput["prefer"]>("issue");

  const filterActive = computed(
    () => !isShowingAllCategories.value || selectedTags.value.length > 0,
  );

  /** Tekst die alleen verandert als het filter verandert, bijvoorbeeld "30km+school|1,3". */
  const filterId = computed(() => {
    const tags = [...selectedTags.value].sort().join("+");
    const categories = isShowingAllCategories.value
      ? "all"
      : [...visibleCategoryIds.value].sort((a, b) => a - b).join(",");
    return `${tags}|${categories}`;
  });

  // Eén klik kan het onderwerp én het filter wijzigen. Dan wint het onderwerp.
  // Daarom "sync": beide watchers lopen dan direct, binnen dezelfde tick.
  let issueChangedThisTick = false;
  watch(
    selectedId,
    () => {
      prefer.value = "issue";
      issueChangedThisTick = true;
      nextTick(() => (issueChangedThisTick = false));
    },
    { flush: "sync" },
  );
  watch(
    filterId,
    () => {
      if (!issueChangedThisTick) prefer.value = "overview";
    },
    { flush: "sync" },
  );

  // ---------------------------------------------------------------------------
  // Het doel, en de kaart erheen bewegen
  // ---------------------------------------------------------------------------

  /** Wat in beeld hoort; undefined zolang dat nog niet bekend is. */
  const target = computed<FocusTarget | undefined>(() => {
    if (!isLoaded.value) return undefined;
    return resolveFocusTarget({
      prefer: prefer.value,
      areaBbox,
      selectedId: selectedId.value,
      issue: issue.value as FocusInput["issue"],
      filterActive: filterActive.value,
      selectedIssues: selectedIssues.value,
    });
  });
  const targetKey = computed(() => target.value && focusKey(target.value));

  /** De kaart heeft een grootte en toont het startbeeld. */
  let isStarted = false;
  /** Sleutel van het doel dat nu in beeld is; undefined bij het startbeeld. */
  let shownKey: string | undefined;

  function fitTarget(newTarget: FocusTarget) {
    const view = mapRef.value?.map?.getView();
    if (!view) return;
    const maxZoom = getMaxZoom(newTarget, view.getZoom() ?? 0);
    view.cancelAnimations();
    view.fit(transformBboxToOpenLayers(newTarget.bbox), {
      padding: padding.value,
      maxZoom,
      duration: MOVE_DURATION,
      easing: easeOut,
    });
  }

  /**
   * Beweegt naar het doel, als dat nog niet in beeld is. Met `force` ook als het
   * doel gelijk bleef, bijvoorbeeld omdat de gebruiker de kaart heeft verschoven.
   */
  function moveToTarget({ force = false } = {}) {
    if (!target.value || !isStarted || !mapRef.value?.map) return;
    if (!force && targetKey.value === shownKey) return;
    shownKey = targetKey.value;
    fitTarget(target.value);
  }

  // Wacht even, zodat wijzigingen vlak na elkaar samen één beweging geven:
  // het laden van onderwerpen, berichten van de server, een tag plus een categorie.
  const moveToTargetSoon = useDebounceFn(() => moveToTarget(), 150);

  watch(targetKey, (newKey) => {
    if (isEditing.value) {
      // Een eigen wijziging mag de kaart niet verschuiven. Onthoud het nieuwe
      // doel, zodat de kaart dat na het bewerken ook niet alsnog doet.
      shownKey = newKey;
      return;
    }
    moveToTargetSoon();
  });

  // ---------------------------------------------------------------------------
  // Het startbeeld
  // ---------------------------------------------------------------------------

  /** Toont direct het hele gebied, of zonder gebied het ingestelde middelpunt. */
  function showStartView(map: OLMap) {
    const view = map.getView();
    if (areaBbox) {
      view.fit(transformBboxToOpenLayers(areaBbox), { padding: padding.value });
      return;
    }
    const { centerLon, centerLat, initialZoom } = useRuntimeConfig().public.map;
    view.setCenter(
      fromLonLat([
        parseFloat(String(centerLon)),
        parseFloat(String(centerLat)),
      ]),
    );
    view.setZoom(parseInt(String(initialZoom)));
  }

  // Eenmalig, zodra de kaart een grootte heeft.
  watch(
    [() => mapRef.value?.map, mapSize],
    ([map, [width, height]]) => {
      if (!map || !width || !height || isStarted) return;
      isStarted = true;
      map.updateSize();
      showStartView(map);
      moveToTargetSoon();
    },
    { immediate: true },
  );

  // ---------------------------------------------------------------------------
  // Opnieuw passend maken als de ruimte op het scherm verandert
  // ---------------------------------------------------------------------------

  // Volgt het slepen van het paneel op een telefoon: kort wachten, maar tijdens
  // het slepen minstens elke 150 ms bijwerken.
  const refitSoon = useDebounceFn(
    () => {
      if (isEditing.value) return;
      moveToTarget({ force: true });
    },
    80,
    { maxWait: 150 },
  );

  // Vergelijk als tekst: de legenda geeft na elke filterwijziging haar grootte
  // opnieuw door, en een gelijke waarde mag een lopende beweging niet afbreken.
  watch(
    () => padding.value.join(","),
    () => {
      const map = mapRef.value?.map;
      if (!isStarted || !map) return;
      if (shownKey === undefined) showStartView(map);
      else refitSoon();
    },
  );

  watch(mapSize, () => {
    if (target.value) fitTarget(target.value);
  });

  // ---------------------------------------------------------------------------
  // Voor de kaart zelf
  // ---------------------------------------------------------------------------

  /**
   * Brengt het doel opnieuw in beeld. Met `overview` worden dat alle onderwerpen
   * (of die van het filter), ook als er een onderwerp gekozen is.
   */
  function refit({ overview = false } = {}) {
    if (overview) prefer.value = "overview";
    // Bij het startbeeld is er nog geen doel om opnieuw in beeld te brengen.
    else if (shownKey === undefined) return;
    return refitSoon();
  }

  /** Zoomt in op een cluster, tot de punten los van elkaar te zien zijn. */
  function focusCluster(features: Feature<Point>[]) {
    const view = mapRef.value?.map?.getView();
    if (!view || isEditing.value || !features.length) return;
    const extent = boundingExtent(
      features.map((feature) => feature.getGeometry()!.getCoordinates()),
    );
    view.cancelAnimations();
    view.fit(extent, {
      padding: padding.value,
      size: mapSize.value,
      // Ook punten op precies dezelfde plek vallen bij dit niveau uit elkaar.
      maxZoom: CLUSTER_MAX_ZOOM,
      duration: MOVE_DURATION,
      easing: easeOut,
    });
  }

  return { refit, focusCluster };
}
