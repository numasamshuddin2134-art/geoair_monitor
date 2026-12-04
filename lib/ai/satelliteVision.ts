import { GoogleGenerativeAI } from "@google/generative-ai";
import { SatelliteAnalysisSchema } from "./satelliteSchema";
import { SATELLITE_BANDS } from "../providers/satellite";
import {
  SatelliteAnalysisResult,
  SatelliteBand,
  SatelliteBbox,
} from "../types/satellite";
import { EnvironmentalProfile } from "../types/environmental";

const GEMINI_API_KEY = process.env.GEMINI_API_KEY || "KEY";
const genAI = new GoogleGenerativeAI(GEMINI_API_KEY);

const CANDIDATE_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.5-flash",
  "gemini-3.8-flash",
];

export async function analyzeSatelliteImagery(params: {
  imageBase64?: string | null;
  mimeType?: "image/png" | "image/jpeg";
  band: SatelliteBand;
  bbox: SatelliteBbox;
  captureDate: string;
  locationName: string;
  profile?: EnvironmentalProfile | null;
}): Promise<SatelliteAnalysisResult> {
  const { imageBase64, mimeType, band, bbox, captureDate, locationName, profile } = params;
  const bandMeta = SATELLITE_BANDS[band];

  const telemetryBlock = profile
    ? `
CO-LOCATED GROUND & SENSOR TELEMETRY:
- Location: ${profile.location.name} (${profile.location.latitude.toFixed(3)}°N, ${profile.location.longitude.toFixed(3)}°E)
- US EPA AQI: ${profile.airQuality.usAqi} (${profile.airQuality.category.label})
- Dominant Pollutant: ${profile.airQuality.dominantPollutant}
- PM2.5: ${profile.airQuality.pollutants.pm2_5?.value ?? "N/A"} µg/m³ | PM10: ${profile.airQuality.pollutants.pm10?.value ?? "N/A"} µg/m³
- Surface Weather: ${profile.weather.temperature}°C, Humidity ${profile.weather.relativeHumidity}%, Wind ${profile.weather.windSpeed} km/h from ${profile.weather.windCompass} (${profile.weather.windDirection}°), ${profile.weather.weatherDescription}
- NASA FIRMS Active Thermal Hotspots: ${profile.fires.count} detections
${profile.areaMetrics?.isPolygon ? `- Polygon Territory: ${profile.areaMetrics.areaKm2} km², Avg AQI ${profile.areaMetrics.avgAqi}, Max AQI ${profile.areaMetrics.maxAqi}` : ""}
`
    : `
TARGET SECTOR COORDINATES:
- Location: ${locationName}
- Bounding Box: [${bbox.minLng}, ${bbox.minLat}] to [${bbox.maxLng}, ${bbox.maxLat}]
`;

  const prompt = `
You are a senior Earth Observation & Remote Sensing Analyst for GeoAir Monitor.
Analyze the attached satellite imagery snapshot along with co-located ground telemetry.

ORBITAL PASS METADATA:
- Spectral Band / Product: ${bandMeta.name} (${bandMeta.sensor}, ${bandMeta.resolution})
- Observation Pass: ${captureDate}
- Bounding Box (WGS-84): W ${bbox.minLng.toFixed(3)}°, S ${bbox.minLat.toFixed(3)}° to E ${bbox.maxLng.toFixed(3)}°, N ${bbox.maxLat.toFixed(3)}°
- Product Description: ${bandMeta.description}
${telemetryBlock}

INSTRUCTIONS:
Inspect the visual characteristics in the satellite image carefully (cloud decks, atmospheric haze/smog veil, smoke plumes, aerosol/thermal color intensity if AOD/LST band, urban sprawl, industrial corridors, agricultural grids, forest cover, river valleys, coastlines, arid terrain). Cross-reference what is visible from orbit with the ground telemetry.

Return ONLY valid JSON with these exact keys (no markdown fences):
1. "summary": 2-3 sentence authoritative orbital imagery assessment.
2. "atmosphericClarity": Exactly one of ["CLEAR", "LIGHT_HAZE", "DENSE_HAZE_SMOKE", "CLOUD_OBSCURED"].
3. "cloudCoverEstimatePct": Integer 0-100 estimating cloud obstruction in the frame.
4. "hazeSmokeIndex": Integer 0-100 estimating visible haze/smoke/aerosol optical density.
5. "dominantSurfaceClass": Concise terrain/land-use label (e.g. "Dense Urban / Industrial Basin", "Agricultural & Rural Belt", "Forested Terrain", "Coastal / Estuarine Zone", "Arid / Semi-Arid Corridor").
6. "detectedFeatures": Array of 1 to 4 objects, each with:
   - "type": one of ["smoke_plume", "haze_layer", "thermal_anomaly", "cloud_deck", "dust_corridor", "vegetation_stress", "urban_heat"]
   - "severity": one of ["low", "moderate", "high"]
   - "description": 1 concise sentence describing the spatial pattern or indicator.
7. "plumeDispersionNote": 1-2 sentences describing likely aerosol/smoke transport trajectory relative to terrain and wind vector.
8. "groundCorrelation": 1-2 sentences correlating the orbital visual signature with surface AQI, PM2.5, or FIRMS fire detections.
9. "recommendations": Array of 2 to 3 actionable remote-sensing or field monitoring follow-ups.
10. "confidenceScore": Integer 70-98 reflecting visibility and analytical certainty.
`;

  if (imageBase64 && mimeType) {
    for (const modelName of CANDIDATE_MODELS) {
      try {
        const model = genAI.getGenerativeModel({
          model: modelName,
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.25,
          },
        });

        const response = await model.generateContent([
          prompt,
          {
            inlineData: {
              data: imageBase64,
              mimeType,
            },
          },
        ]);

        const text = response.response.text();
        const cleaned = text.replace(/```json/gi, "").replace(/```/g, "").trim();
        const rawJson = JSON.parse(cleaned);
        const parsed = SatelliteAnalysisSchema.safeParse(rawJson);

        if (parsed.success) {
          return {
            ...parsed.data,
            analysisMode: "gemini_vision",
          };
        } else {
          console.warn("[SatelliteVision] Schema validation failed for", modelName, parsed.error);
        }
      } catch (err: any) {
        console.warn(`[SatelliteVision] Model ${modelName} failed:`, err?.message || err);
      }
    }
  }

  return generateDeterministicSatelliteAnalysis(band, locationName, profile);
}

function generateDeterministicSatelliteAnalysis(
  band: SatelliteBand,
  locationName: string,
  profile?: EnvironmentalProfile | null
): SatelliteAnalysisResult {
  const aqi = profile?.airQuality.usAqi ?? 65;
  const fires = profile?.fires.count ?? 0;
  const windSpeed = profile?.weather.windSpeed ?? 12;
  const windCompass = profile?.weather.windCompass ?? "NW";
  const temp = profile?.weather.temperature ?? 24;
  const bandMeta = SATELLITE_BANDS[band];

  let atmosphericClarity: SatelliteAnalysisResult["atmosphericClarity"] = "CLEAR";
  let hazeSmokeIndex = 22;

  if (aqi > 175 || fires > 6) {
    atmosphericClarity = "DENSE_HAZE_SMOKE";
    hazeSmokeIndex = Math.min(96, Math.round(55 + aqi / 8));
  } else if (aqi > 90 || fires > 0) {
    atmosphericClarity = "LIGHT_HAZE";
    hazeSmokeIndex = Math.min(72, Math.round(30 + aqi / 5));
  }

  const features: SatelliteAnalysisResult["detectedFeatures"] = [];

  if (fires > 0) {
    features.push({
      type: "smoke_plume",
      severity: fires > 5 ? "high" : "moderate",
      description: `${fires} active VIIRS thermal anomaly source(s) indicate localized biomass or industrial combustion plumes in sector.`,
    });
  }

  if (aqi > 100) {
    features.push({
      type: "haze_layer",
      severity: aqi > 180 ? "high" : "moderate",
      description: `Boundary-layer particulate accumulation (AQI ${aqi}) produces optical scattering across low-lying terrain.`,
    });
  }

  if (temp > 34 || band === "thermal_lst") {
    features.push({
      type: "urban_heat",
      severity: temp > 38 ? "high" : "moderate",
      description: `Elevated daytime surface skin heating (${temp}°C ambient) intensifies convective mixing and photochemical ozone.`,
    });
  }

  if (features.length === 0) {
    features.push({
      type: "haze_layer",
      severity: "low",
      description: `Nominal optical transparency observed in ${bandMeta.shortName} pass with minimal boundary-layer aerosol loading.`,
    });
  }

  return {
    summary: `${bandMeta.name} acquisition over ${locationName} indicates ${atmosphericClarity.toLowerCase().replace(/_/g, " ")} atmospheric column conditions. Surface observations align with an AQI of ${aqi} and ${fires} co-located thermal hotspot(s).`,
    atmosphericClarity,
    cloudCoverEstimatePct: profile?.weather.weatherCode && profile.weather.weatherCode >= 2 ? 42 : 14,
    hazeSmokeIndex,
    dominantSurfaceClass: "Mixed Urban & Peri-Urban Basin",
    detectedFeatures: features,
    plumeDispersionNote: `Prevailing ${windCompass} winds at ${windSpeed} km/h govern aerosol drift along the sector's primary downwind corridor.`,
    groundCorrelation: `Orbital aerosol signature is consistent with surface PM2.5 (${profile?.airQuality.pollutants.pm2_5?.value ?? "N/A"} µg/m³) and ${fires} FIRMS detections.`,
    recommendations: [
      "Compare True Color pass against Aerosol AOD band to isolate fine-particulate haze from low cloud decks.",
      "Monitor downwind receptors along the " + windCompass + " transport vector over the next 12–24 hours.",
      "Schedule a follow-up high-resolution optical check if thermal hotspots increase.",
    ],
    confidenceScore: 86,
    analysisMode: "telemetry_synthesis",
  };
}
