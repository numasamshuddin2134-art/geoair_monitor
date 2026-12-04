/**
 * Multi-horizon pollution forecasting and meteorological dispersion types
 */

export type ForecastHorizon = "24h" | "72h" | "120h";

export type ForecastTrajectory = "IMPROVING" | "WORSENING" | "VOLATILE" | "STEADY";

export interface ForecastHourlyPoint {
  isoTime: string;
  label: string;
  dayLabel: string;
  usAqi: number;
  pm2_5: number;
  pm10: number;
  no2: number;
  ozone: number;
  aod: number;
  temperature: number;
  precipitation: number;
  windSpeed: number;
  windDirection: number;
  windCompass: string;
  dispersionRisk: "LOW" | "MODERATE" | "HIGH";
}

export interface DailyForecastSummary {
  date: string;
  dayName: string;
  minAqi: number;
  avgAqi: number;
  maxAqi: number;
  peakPm25: number;
  dominantPollutant: string;
  avgWindSpeed: number;
  totalPrecip: number;
  categoryLabel: string;
  categoryColor: string;
}

export interface ForecastAiOutlook {
  headline: string;
  trajectory: ForecastTrajectory;
  dispersionDrivers: string;
  peakRiskWindow: string;
  advisory: string;
  confidenceScore: number;
  mode: "gemini" | "deterministic";
}

export interface PollutionForecastSummary {
  currentAqi: number;
  avgAqi: number;
  peakAqi: number;
  peakTime: string;
  minAqi: number;
  bestWindowLabel: string;
  whoExceedanceHours: number;
  totalForecastHours: number;
  stagnationHours: number;
  trajectory: ForecastTrajectory;
}

export interface PollutionForecastResult {
  latitude: number;
  longitude: number;
  locationName: string;
  horizon: ForecastHorizon;
  points: ForecastHourlyPoint[];
  dailySummaries: DailyForecastSummary[];
  summary: PollutionForecastSummary;
  aiOutlook: ForecastAiOutlook;
  cached: boolean;
  updatedAt: string;
}
