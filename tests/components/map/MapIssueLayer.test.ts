// @vitest-environment jsdom
//
// IssueLayer draait hier met de echte vue3-openlayers-componenten. Alleen de
// kaart zelf is gemockt: die houdt bij welke lagen en interacties zijn toegevoegd.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount, type VueWrapper } from "@vue/test-utils";
import { computed, nextTick, reactive, toRaw, useTemplateRef } from "vue";
import { Collection, Feature } from "ol";
import type { FeatureLike } from "ol/Feature";
import type VectorLayer from "ol/layer/Vector";
import type VectorSource from "ol/source/Vector";
import Cluster from "ol/source/Cluster";
import { Point } from "ol/geom";
import { fromLonLat, get as getProjection } from "ol/proj";
import type Modify from "ol/interaction/Modify";
import { ModifyEvent } from "ol/interaction/Modify";
import { Style } from "ol/style";
import { OlVectorLayer } from "vue3-openlayers/layers";
import { OlSourceCluster, OlSourceVector } from "vue3-openlayers/sources";
import { OlFeature } from "vue3-openlayers/map";
import {
  OlGeomPoint,
  OlGeomLineString,
  OlGeomPolygon,
} from "vue3-openlayers/geometries";
import { OlInteractionModify } from "vue3-openlayers/interactions";
import type { MapIssue, Issue } from "../../../shared/types/Issue";
import MapIssueFeature from "../../../app/components/map/MapIssueFeature.vue";
import IssueLayer from "../../../app/components/map/MapIssueLayer.vue";

// ---------------------------------------------------------------------------
// Testdata
// ---------------------------------------------------------------------------

function issue(
  id: number,
  geometry: Issue["geometry"],
  categoryId = 1,
): MapIssue {
  return {
    id,
    geometry,
    title: `Onderwerp ${id}`,
    tags: ["veilig"],
    category_id: categoryId,
    imageUrl: null,
    category: {
      id: categoryId,
      name: "Categorie",
      color: "red",
      description: "",
      created_at: "2026-01-01",
    },
  };
}

function pointAt(lon: number, lat: number): Issue["geometry"] {
  return { type: "Point", coordinates: [lon, lat] };
}

const pointIssue = issue(1, pointAt(6, 52));
const lineIssue = issue(2, {
  type: "LineString",
  coordinates: [
    [6, 52],
    [6.1, 52.1],
  ],
});
const polygonIssue = issue(3, {
  type: "Polygon",
  coordinates: [
    [
      [6, 52],
      [6.1, 52],
      [6, 52.1],
      [6, 52],
    ],
  ],
});

// ---------------------------------------------------------------------------
// Mock-kaart: houdt de huidige lagen en interacties bij
// ---------------------------------------------------------------------------

const mapLayers: VectorLayer[] = [];
const mapInteractions: Modify[] = [];
const map = {
  addLayer: vi.fn((layer: VectorLayer) => mapLayers.push(layer)),
  removeLayer: vi.fn((layer: VectorLayer) =>
    mapLayers.splice(mapLayers.indexOf(layer), 1),
  ),
  addInteraction: vi.fn((interaction: Modify) =>
    mapInteractions.push(interaction),
  ),
  removeInteraction: vi.fn((interaction: Modify) =>
    mapInteractions.splice(mapInteractions.indexOf(interaction), 1),
  ),
};

/** De gewone laag met alle onderwerpen (punten, lijnen en vlakken). */
function issueLayer() {
  return mapLayers.find((layer) => !(layer.getSource() instanceof Cluster))!;
}
function issueSource() {
  return issueLayer().getSource() as VectorSource;
}

/** De clusterlagen: één per categorie, alleen met punten. */
function clusterLayers() {
  return mapLayers.filter((layer) => layer.getSource() instanceof Cluster);
}
function clusterSources() {
  return clusterLayers().map((layer) => layer.getSource() as Cluster);
}

/** De punten in een clusterlaag, voordat ze gegroepeerd zijn. */
function pointsIn(cluster: Cluster) {
  return cluster.getSource()!.getFeatures();
}

/**
 * Laat OpenLayers de clusters berekenen voor de hele wereld, op 1 meter per
 * pixel. Geeft het aantal punten per cluster terug.
 */
function clusterSizes(cluster: Cluster) {
  cluster.loadFeatures([-1e8, -1e8, 1e8, 1e8], 1, getProjection("EPSG:3857")!);
  return cluster
    .getFeatures()
    .map((cluster) => (cluster.get("features") as Feature[]).length);
}

function findById(source: VectorSource, id: number) {
  return source.getFeatures().find((feature) => feature.get("id") === id)!;
}

/** Of de gewone laag dit feature tekent (een stijl teruggeeft). */
function isDrawnInIssueLayer(feature: FeatureLike) {
  return issueLayer().getStyleFunction()!(feature, 1) !== undefined;
}

// ---------------------------------------------------------------------------
// Mounten
// ---------------------------------------------------------------------------

let wrapper: VueWrapper;
const selectedFeatures = new Collection<Feature<Point>>();
const featureStyle = vi.fn(() => new Style());

/** Onder zoom 18 worden punten geclusterd. */
const CLUSTER_ZOOM = 17;

function mountLayer(props: Record<string, unknown> = {}) {
  wrapper = mount(IssueLayer, {
    props: {
      issues: [pointIssue, lineIssue, polygonIssue],
      selectedFeatures,
      featureStyle,
      modifyEnabled: false,
      ...props,
    },
    global: {
      provide: { map },
      components: {
        MapIssueFeature,
        "ol-vector-layer": OlVectorLayer,
        "ol-source-vector": OlSourceVector,
        "ol-source-cluster": OlSourceCluster,
        "ol-feature": OlFeature,
        "ol-geom-point": OlGeomPoint,
        "ol-geom-line-string": OlGeomLineString,
        "ol-geom-polygon": OlGeomPolygon,
        "ol-interaction-modify": OlInteractionModify,
      },
    },
  });
}

/** vue3-openlayers werkt de kaart pas na twee ticks bij. */
async function settle() {
  await nextTick();
  await nextTick();
}

async function setProps(props: Record<string, unknown>) {
  await wrapper.setProps(props);
  await settle();
}

beforeEach(() => {
  vi.clearAllMocks();
  mapLayers.length = 0;
  mapInteractions.length = 0;
  selectedFeatures.clear();
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("useTemplateRef", useTemplateRef);
});
afterEach(() => {
  wrapper?.unmount();
  vi.unstubAllGlobals();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("IssueLayer: onderwerpen tekenen", () => {
  beforeEach(async () => {
    mountLayer();
    await settle();
  });

  it("voegt één laag toe die niet in de lagenkiezer verschijnt", () => {
    expect(mapLayers).toHaveLength(1);
    expect(issueLayer().get("displayInLayerSwitcher")).toBe(false);
  });

  it("maakt voor elk onderwerp een feature met de juiste vorm", () => {
    expect(findById(issueSource(), 1).getGeometry()!.getType()).toBe("Point");
    expect(findById(issueSource(), 2).getGeometry()!.getType()).toBe(
      "LineString",
    );
    expect(findById(issueSource(), 3).getGeometry()!.getType()).toBe("Polygon");
  });

  it("geeft titel en tags mee aan het feature", () => {
    const feature = findById(issueSource(), 1);
    expect(feature.get("title")).toBe("Onderwerp 1");
    expect(feature.get("tags")).toEqual(["veilig"]);
  });

  it("zet lengte- en breedtegraad om naar kaartcoördinaten (Web Mercator)", () => {
    const point = findById(issueSource(), 1).getGeometry() as Point;
    expect(point.getCoordinates()[0]).toBeCloseTo(fromLonLat([6, 52])[0]!, 5);
    expect(point.getCoordinates()[1]).toBeCloseTo(fromLonLat([6, 52])[1]!, 5);
  });

  it.each([pointIssue, lineIssue, polygonIssue])(
    "behoudt de vorm als alleen de titel wijzigt ($geometry.type)",
    async (original) => {
      const edited = reactive(structuredClone(original));
      await setProps({ issues: [edited] });

      edited.title = "Gewijzigd";
      await settle();

      const feature = findById(issueSource(), original.id);
      expect(feature.get("title")).toBe("Gewijzigd");
      expect(feature.getGeometry()!.getType()).toBe(original.geometry.type);
    },
  );

  it.each([
    { type: "GeometryCollection", geometries: [] },
    { type: "MultiPoint", coordinates: [[6, 52]] },
  ])("slaat een $type over en tekent de rest", async (geometry) => {
    const unsupported = issue(9, geometry as unknown as Issue["geometry"]);
    await setProps({ issues: [unsupported, pointIssue] });
    expect(
      issueSource()
        .getFeatures()
        .map((f) => f.get("id")),
    ).toEqual([1]);
  });

  it("tekent de rest van de kaart als een vlak leeg is", async () => {
    const empty = issue(9, { type: "Polygon", coordinates: [] });
    await setProps({ issues: [empty, pointIssue] });
    expect(findById(issueSource(), 1).getGeometry()).toBeDefined();
  });

  it("rekent elk punt van een lijn apart om, ook als er één een hoogte heeft", async () => {
    const line = issue(9, {
      type: "LineString",
      coordinates: [
        [6, 52],
        [6, 53, 1],
      ],
    });
    await setProps({ issues: [line] });
    const [west, south, east, north] = findById(issueSource(), 9)
      .getGeometry()!
      .getExtent();
    expect([west, south]).toEqual(fromLonLat([6, 52]));
    expect([east, north]).toEqual(fromLonLat([6, 53]));
  });

  it("tekent elk feature met de meegegeven featureStyle", () => {
    const feature = findById(issueSource(), 1);
    expect(issueLayer().getStyleFunction()!(feature, 1)).toBeInstanceOf(Style);
    expect(featureStyle).toHaveBeenCalledWith(feature);
  });

  it("toont alleen de onderwerpen die nog in de lijst staan", async () => {
    await setProps({ issues: [lineIssue] });
    expect(
      issueSource()
        .getFeatures()
        .map((f) => f.get("id")),
    ).toEqual([2]);
  });

  it("haalt de laag van de kaart als het component verdwijnt", () => {
    const layer = issueLayer();
    wrapper.unmount();
    expect(map.removeLayer).toHaveBeenCalledWith(layer);
  });
});

describe("IssueLayer: vormen aanpassen (Modify)", () => {
  beforeEach(async () => {
    mountLayer();
    await settle();
    selectedFeatures.push(new Feature(new Point([0, 0])));
  });

  it("voegt geen Modify toe zolang aanpassen uit staat", () => {
    expect(mapInteractions).toHaveLength(0);
  });

  it("voegt Modify toe voor de gedeelde selectie als aanpassen aan gaat", async () => {
    await setProps({ modifyEnabled: true });
    expect(mapInteractions).toHaveLength(1);
    const modify = wrapper.getComponent(OlInteractionModify);
    expect(toRaw(modify.props("features"))).toBe(selectedFeatures);
  });

  it("geeft het modifyend-event van OpenLayers door", async () => {
    await setProps({ modifyEnabled: true });
    const event = new ModifyEvent("modifyend", selectedFeatures, undefined!);
    mapInteractions[0]!.dispatchEvent(event);
    expect(wrapper.emitted("modifyend")).toEqual([[event]]);
  });

  it("haalt Modify weg als aanpassen weer uit gaat", async () => {
    await setProps({ modifyEnabled: true });
    await setProps({ modifyEnabled: false });
    expect(mapInteractions).toHaveLength(0);
  });
});

describe("IssueLayer: clusteren van punten", () => {
  // Drie punten op dezelfde plek: twee in categorie 1, één in categorie 2.
  // Plus een lijn en een vlak, die nooit geclusterd worden.
  const point1 = issue(1, pointAt(6, 52), 1);
  const point4 = issue(4, pointAt(6, 52), 1);
  const point5 = issue(5, pointAt(6, 52), 2);
  const allIssues = [point1, point4, point5, lineIssue, polygonIssue];

  beforeEach(async () => {
    mountLayer({
      issues: allIssues,
      clusterEnabled: true,
      zoom: CLUSTER_ZOOM,
      editing: false,
    });
    await settle();
  });

  describe("tijdens clusteren", () => {
    it("maakt naast de gewone laag één clusterlaag per categorie", () => {
      expect(clusterLayers()).toHaveLength(2);
      expect(
        clusterSources()
          .map(pointsIn)
          .map((p) => p.length),
      ).toEqual([
        2, // categorie 1: punt 1 en 4
        1, // categorie 2: punt 5
      ]);
    });

    it("voegt punten binnen 20 pixels samen", () => {
      for (const cluster of clusterSources()) {
        expect(cluster.getDistance()).toBe(20);
        expect(cluster.getMinDistance()).toBe(0);
      }
    });

    it("voegt punten op dezelfde plek alleen samen binnen één categorie", () => {
      const [category1, category2] = clusterSources();
      expect(clusterSizes(category1!)).toEqual([2]);
      expect(clusterSizes(category2!)).toEqual([1]);
    });

    it("tekent een cluster met de meegegeven featureStyle", () => {
      const [category1] = clusterSources();
      clusterSizes(category1!);
      const cluster = category1!.getFeatures()[0]!;
      featureStyle.mockClear();

      expect(
        clusterLayers()[0]!.getStyleFunction()!(cluster, 1),
      ).toBeInstanceOf(Style);
      expect(featureStyle).toHaveBeenCalledWith(cluster);
    });

    it("tekent punten niet meer in de gewone laag, lijnen en vlakken wel", () => {
      expect(isDrawnInIssueLayer(findById(issueSource(), 1))).toBe(false);
      expect(isDrawnInIssueLayer(findById(issueSource(), 2))).toBe(true);
      expect(isDrawnInIssueLayer(findById(issueSource(), 3))).toBe(true);
    });

    it("berekent de clusters niet opnieuw bij een kleine zoomstap", async () => {
      // Zoomen gebeurt continu; opnieuw clusteren bij elke stap is te traag.
      const [category1] = clusterSources();
      const pointChanged = vi.fn();
      const clustersChanged = vi.fn();
      category1!.getSource()!.on("changefeature", pointChanged);
      category1!.on("change", clustersChanged);

      await setProps({ zoom: CLUSTER_ZOOM + 0.1 });

      expect(pointChanged).not.toHaveBeenCalled();
      expect(clustersChanged).not.toHaveBeenCalled();
    });
  });

  describe("bij wijzigingen in de onderwerpen", () => {
    it("neemt een nieuwe titel en locatie van een punt over in zijn cluster", async () => {
      const moved = issue(1, pointAt(6.01, 52), 1);
      moved.title = "Gewijzigd";

      await setProps({ issues: [moved, point4, point5] });

      const [category1] = clusterSources();
      const point = findById(category1!.getSource()!, 1);
      expect(point.get("title")).toBe("Gewijzigd");
      const [x] = (point.getGeometry() as Point).getCoordinates();
      expect(x).toBeCloseTo(fromLonLat([6.01, 52])[0]!, 5);
    });

    it("splitst een cluster als een punt ver genoeg wegschuift", async () => {
      // 0,01 graad is ongeveer 700 meter: ruim meer dan 20 pixels van 1 meter.
      const [category1] = clusterSources();
      const clustersChanged = vi.fn();
      category1!.on("change", clustersChanged);

      await setProps({ issues: [issue(1, pointAt(6.01, 52), 1), point4] });

      expect(clustersChanged).toHaveBeenCalled();
      expect(clusterSizes(category1!)).toEqual([1, 1]);
    });

    it("haalt een verwijderd punt uit zijn cluster", async () => {
      await setProps({ issues: [point1, point5] });
      const [category1] = clusterSources();
      expect(pointsIn(category1!).map((p) => p.get("id"))).toEqual([1]);
    });

    it("haalt de clusterlaag weg als zijn categorie leeg raakt", async () => {
      await setProps({ issues: [point1, point4] });
      expect(clusterLayers()).toHaveLength(1);
    });
  });

  describe("stopt met clusteren", () => {
    it("vanaf zoom 18, zodat elk punt apart te zien is", async () => {
      await setProps({ zoom: 18 });
      expect(clusterLayers()).toHaveLength(0);
      expect(isDrawnInIssueLayer(findById(issueSource(), 1))).toBe(true);
    });

    it("tijdens bewerken, zodat het punt te verslepen is", async () => {
      await setProps({ editing: true });
      expect(clusterLayers()).toHaveLength(0);
      expect(isDrawnInIssueLayer(findById(issueSource(), 1))).toBe(true);
    });

    it("als clusteren wordt uitgezet", async () => {
      await setProps({ clusterEnabled: false });
      expect(clusterLayers()).toHaveLength(0);
      expect(isDrawnInIssueLayer(findById(issueSource(), 1))).toBe(true);
    });

    it("en begint weer na het bewerken", async () => {
      await setProps({ editing: true });
      await setProps({ editing: false });
      expect(clusterLayers()).toHaveLength(2);
      expect(isDrawnInIssueLayer(findById(issueSource(), 1))).toBe(false);
    });
  });
});
