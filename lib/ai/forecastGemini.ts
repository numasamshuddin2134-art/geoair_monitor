import { GoogleGenerativeAI } from "@google/generative-ai";
import { z } from "zod";
import {
  DailyForecastSummary,
  ForecastAiOutlook,
  ForecastHorizon,
  PollutionForecastSummary,
} from "../types/forecast";

const GEMINI_API_KEY = process.env.GEMINI_API_KEY || "KEY";
const genAI = new GoogleGenerativeAI(GEMINI_API_KEY);

const CANDIDATE_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.5-flash",
  "gemini-3.8-flash",
];

const ForecastOutlookSchema = z.object({
  headline: z.string(),
  trajectory: z.enum(["IMPROVING", "WORSENING", "VOLATILE", "STEADY"]),
  dispersionDrivers: z.string(),
  peakRiskWindow: z.string(),
  advisory: z.string(),
  confidenceScore: z.number().min(60).max(99),
});

export async function generateForecastOutlook(params: {
  locationName: string;
  horizon: ForecastHorizon;
  summary: PollutionForecastSummary;
  dailySummaries: DailyForecastSummary[];
}): Promise<ForecastAiOutlook> {
  const { locationName, horizon, summary, dailySummaries } = params;

  const dailyLines = dailySummaries
    .map(
      (d) =>
        `- ${d.dayName} (${d.date}): AQI ${d.minAqi}–${d.maxAqi} (avg ${d.avgAqi}, ${d.categoryLabel}), Peak PM2.5 ${d.peakPm25} µg/m³, Dominant ${d.dominantPollutant}, Wind ${d.avgWindSpeed} km/h, Rain ${d.totalPrecip} mm`
    )
    .join("\n");

  const prompt = `
You are an atmospheric dispersion & air quality forecasting specialist for GeoAir Monitor.
Analyze the following ${horizon.toUpperCase()} pollution forecast for ${locationName}:

FORECAST SUMMARY:
- Current / Initial AQI: ${summary.currentAqi}
- Forecast Average AQI: ${summary.avgAqi}
- Peak Predicted AQI: ${summary.peakAqi} at ${summary.peakTime}
- Optimal Clean-Air Window: ${summary.bestWindowLabel} (min AQI ${summary.minAqi})
- Hours Exceeding WHO PM2.5 (15 µg/m³): ${summary.whoExceedanceHours} of ${summary.totalForecastHours} hrs
- Low-Wind Stagnation Hours (< 8 km/h): ${summary.stagnationHours} hrs
- Computed Trajectory: ${summary.trajectory}

DAILY OUTLOOK:
${dailyLines}

Return ONLY valid JSON with these exact keys (no markdown fences):
1. "headline": 1-2 sentence executive forecast summary explaining the air quality outlook.
2. "trajectory": Exactly one of ["IMPROVING", "WORSENING", "VOLATILE", "STEADY"].
3. "dispersionDrivers": 1-2 sentences explaining how wind speed, precipitation washout, and stagnation shape the plume trajectory.
4. "peakRiskWindow": Concise 1 sentence identifying when exposure risk is highest and why.
5. "advisory": 1-2 sentences of timed, practical guidance (when to schedule outdoor activity vs limit exposure).
6. "confidenceScore": Integer between 72 and 96.
`;

  for (const modelName of CANDIDATE_MODELS) {
    try {
      const model = genAI.getGenerativeModel({
        model: modelName,
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0.25,
        },
      });

      const response = await model.generateContent(prompt);
      const text = response.response.text();
      const cleaned = text.replace(/```json/gi, "").replace(/```/g, "").trim();
      const rawJson = JSON.parse(cleaned);
      const parsed = ForecastOutlookSchema.safeParse(rawJson);

      if (parsed.success) {
        return {
          ...parsed.data,
          mode: "gemini",
        };
      }
    } catch (err: any) {
      console.warn(`[ForecastGemini] Model ${modelName} failed:`, err?.message || err);
    }
  }

  return generateDeterministicForecastOutlook(locationName, horizon, summary, dailySummaries);
}

function generateDeterministicForecastOutlook(
  locationName: string,
  horizon: ForecastHorizon,
  summary: PollutionForecastSummary,
  dailySummaries: DailyForecastSummary[]
): ForecastAiOutlook {
  const maxRainDay = dailySummaries.reduce(
    (best, cur) => (cur.totalPrecip > best.totalPrecip ? cur : best),
    dailySummaries[0] || {
      dayName: "Upcoming",
      totalPrecip: 0,
      avgWindSpeed: 10,
    }
  );

  const trajectoryText =
    summary.trajectory === "IMPROVING"
      ? "gradual atmospheric clearing"
      : summary.trajectory === "WORSENING"
      ? "progressive particulate buildup"
      : summary.trajectory === "VOLATILE"
      ? "fluctuating diurnal pollution spikes"
      : "steady boundary-layer conditions";

  const dispersionDrivers =
    maxRainDay && maxRainDay.totalPrecip >= 1
      ? `Projected precipitation (${maxRainDay.totalPrecip} mm on ${maxRainDay.dayName}) and surface winds will aid wet deposition and aerosol washout.`
      : summary.stagnationHours > summary.totalForecastHours * 0.4
      ? `Extended low-wind stagnation (${summary.stagnationHours} hrs < 8 km/h) reduces vertical mixing and traps surface particulates.`
      : `Moderate surface ventilation keeps dispersion steady across the ${horizon.toUpperCase()} window.`;

  return {
    headline: `Forecast for ${locationName} indicates ${trajectoryText} over the next ${horizon.toUpperCase()}, averaging AQI ${summary.avgAqi} with a peak of ${summary.peakAqi}.`,
    trajectory: summary.trajectory,
    dispersionDrivers,
    peakRiskWindow: `Highest exposure risk is projected around ${summary.peakTime} (AQI ${summary.peakAqi}), with ${summary.whoExceedanceHours} hours exceeding WHO PM2.5 guidelines.`,
    advisory: `Schedule strenuous outdoor activities during the cleanest window (${summary.bestWindowLabel}, AQI ~${summary.minAqi}) and limit prolonged exposure near peak hours.`,
    confidenceScore: 86,
    mode: "deterministic",
  };
}
