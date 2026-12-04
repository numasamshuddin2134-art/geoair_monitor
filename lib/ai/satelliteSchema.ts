import { z } from "zod";

export const DetectedSatelliteFeatureSchema = z.object({
  type: z.enum([
    "smoke_plume",
    "haze_layer",
    "thermal_anomaly",
    "cloud_deck",
    "dust_corridor",
    "vegetation_stress",
    "urban_heat",
  ]),
  severity: z.enum(["low", "moderate", "high"]),
  description: z.string(),
});

export const SatelliteAnalysisSchema = z.object({
  summary: z.string(),
  atmosphericClarity: z.enum([
    "CLEAR",
    "LIGHT_HAZE",
    "DENSE_HAZE_SMOKE",
    "CLOUD_OBSCURED",
  ]),
  cloudCoverEstimatePct: z.number().min(0).max(100),
  hazeSmokeIndex: z.number().min(0).max(100),
  dominantSurfaceClass: z.string(),
  detectedFeatures: z.array(DetectedSatelliteFeatureSchema).min(1).max(5),
  plumeDispersionNote: z.string(),
  groundCorrelation: z.string(),
  recommendations: z.array(z.string()).min(2).max(4),
  confidenceScore: z.number().min(50).max(99),
});

export type SatelliteAnalysisSchemaType = z.infer<typeof SatelliteAnalysisSchema>;
