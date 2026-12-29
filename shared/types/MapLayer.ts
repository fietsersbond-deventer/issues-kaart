/** De kaartlagen uit de config; shared/mapLayers.schema.json beschrijft de opties. */
export type MapLayersConfig = {
  /** Achtergronden, waarvan er één zichtbaar is. */
  layers: MapLayer[];
  /** Lagen die een bezoeker eroverheen kan zetten. */
  overlays?: MapLayer[];
};

export type MapLayer = {
  label: string;
  /** Uitleg over de laag, als HTML. */
  description?: string;
  sources: MapLayerSource[];
};

export type MapLayerSource =
  | {
      type: "XYZ";
      options: {
        url: string;
        attributions?: string;
        maxZoom?: number;
      };
    }
  | {
      type: "TileWMS";
      options: {
        url: string;
        params: { LAYERS: string; STYLES?: string } & Record<string, unknown>;
        projection?: string;
        attributions?: string;
      };
    }
  | {
      type: "WMTS";
      options: {
        url: string;
        layer: string;
        matrixSet: string;
        projection: string;
        format: string;
        styles?: string;
        tileZoomLevel?: number;
        tileMatrixPrefix?: string;
        attributions?: string;
      };
    };
