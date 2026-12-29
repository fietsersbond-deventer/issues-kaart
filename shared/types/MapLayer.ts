/** Een achtergrondlaag uit de config; shared/mapLayers.schema.json beschrijft de opties. */
export type MapLayer = { label: string; sources: MapLayerSource[] };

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
