/**
 * Satellite imagery layers, snapshots, and multimodal AI analysis types
 */

export type SatelliteBand = "true_color" | "mapbox_hq" | "aerosol_aod" | "thermal_lst";

export interface SatelliteLegendStop {
  color: string;
  label: string;
}

export interface SatelliteBandMeta {
  id: SatelliteBand;
  name: string;
  shortName: string;
  sensor: string;
  resolution: string;
  description: string;
  gibsLayer?: string;
  tileMatrixSet?: string;
  maxZoom: number;
  ext: "jpg" | "png";
  legend?: SatelliteLegendStop[];
}

export type AtmosphericClarity =
  | "CLEAR"
  | "LIGHT_HAZE"
  | "DENSE_HAZE_SMOKE"
  | "CLOUD_OBSCURED";

export interface DetectedSatelliteFeature {
  type:
    | "smoke_plume"
    | "haze_layer"
    | "thermal_anomaly"
    | "cloud_deck"
    | "dust_corridor"
    | "vegetation_stress"
    | "urban_heat";
  severity: "low" | "moderate" | "high";
  description: string;
}

export interface SatelliteAnalysisResult {
  summary: string;
  atmosphericClarity: AtmosphericClarity;
  cloudCoverEstimatePct: number;
  hazeSmokeIndex: number;
  dominantSurfaceClass: string;
  detectedFeatures: DetectedSatelliteFeature[];
  plumeDispersionNote: string;
  groundCorrelation: string;
  recommendations: string[];
  confidenceScore: number;
  analysisMode: "gemini_vision" | "telemetry_synthesis";
}

export interface SatelliteBbox {
  minLng: number;
  minLat: number;
  maxLng: number;
  maxLat: number;
}

export interface SatelliteSnapshotResponse {
  band: SatelliteBand;
  bandName: string;
  sensor: string;
  resolution: string;
  captureDate: string;
  bbox: SatelliteBbox;
  imageDataUrl: string;
  secondaryImageUrl?: string;
  analysis: SatelliteAnalysisResult;
  cached: boolean;
  updatedAt: string;
}
