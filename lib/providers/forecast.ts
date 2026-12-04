import { firebaseCache } from "../cache/firebaseCache";
import { getAQICategory, getWindCompass } from "./environmental";
import { generateForecastOutlook } from "../ai/forecastGemini";
import {
  DailyForecastSummary,
  ForecastHorizon,
  ForecastHourlyPoint,
  ForecastTrajectory,
  PollutionForecastResult,
  PollutionForecastSummary,
} from "../types/forecast";

export class PollutionForecastProvider {
  async getForecast(
    lat: number,
    lng: number,
    horizon: ForecastHorizon = "72h",
    locationName?: string
  ): Promise<PollutionForecastResult> {
    const roundedLat = Number(lat.toFixed(2));
    const roundedLng = Number(lng.toFixed(2));
    const cacheKey = `forecast_${roundedLat}_${roundedLng}_${horizon}`;

    const cached = await firebaseCache.get<PollutionForecastResult>(cacheKey);
    if (cached) {
      if (locationName && cached.locationName !== locationName) {
        return { ...cached, locationName, cached: true };
      }
      return { ...cached, cached: true };
    }

    const airUrl =
      `https://air-quality-api.open-meteo.com/v1/air-quality` +
      `?latitude=${roundedLat}&longitude=${roundedLng}` +
      `&current=us_aqi` +
      `&hourly=us_aqi,pm2_5,pm10,nitrogen_dioxide,ozone,aerosol_optical_depth` +
      `&forecast_days=5&timezone=auto`;

    const weatherUrl =
      `https://api.open-meteo.com/v1/forecast` +
      `?latitude=${roundedLat}&longitude=${roundedLng}` +
      `&hourly=temperature_2m,precipitation,wind_speed_10m,wind_direction_10m` +
      `&forecast_days=5&timezone=auto`;

    const [airRes, weatherRes] = await Promise.all([
      fetch(airUrl, { headers: { "User-Agent": "GeoAir-Monitor/1.0" } }),
      fetch(weatherUrl, { headers: { "User-Agent": "GeoAir-Monitor/1.0" } }),
    ]);

    if (!airRes.ok || !weatherRes.ok) {
      throw new Error(
        `Forecast API error: Air HTTP ${airRes.status}, Weather HTTP ${weatherRes.status}`
      );
    }

    const [airJson, weatherJson] = await Promise.all([
      airRes.json(),
      weatherRes.json(),
    ]);

    const times: string[] = airJson.hourly?.time || [];
    const rawAqi: Array<number | null> = airJson.hourly?.us_aqi || [];
    const rawPm25: Array<number | null> = airJson.hourly?.pm2_5 || [];
    const rawPm10: Array<number | null> = airJson.hourly?.pm10 || [];
    const rawNo2: Array<number | null> = airJson.hourly?.nitrogen_dioxide || [];
    const rawOzone: Array<number | null> = airJson.hourly?.ozone || [];
    const rawAod: Array<number | null> = airJson.hourly?.aerosol_optical_depth || [];

    const rawTemp: Array<number | null> = weatherJson.hourly?.temperature_2m || [];
    const rawPrecip: Array<number | null> = weatherJson.hourly?.precipitation || [];
    const rawWindSpd: Array<number | null> = weatherJson.hourly?.wind_speed_10m || [];
    const rawWindDir: Array<number | null> = weatherJson.hourly?.wind_direction_10m || [];

    // Align start index to Open-Meteo's reported current time (safe against client clock drift)
    let startIdx = 0;
    const currentTimeStr: string | undefined = airJson.current?.time;
    if (currentTimeStr && times.length > 0) {
      const targetHour = currentTimeStr.slice(0, 13); // YYYY-MM-DDTHH
      const found = times.findIndex((t) => t.startsWith(targetHour));
      if (found >= 0) startIdx = found;
    }

    const horizonHours = horizon === "24h" ? 24 : horizon === "72h" ? 72 : 120;
    const endIdx = Math.min(times.length, startIdx + horizonHours);

    const hourlyAll: ForecastHourlyPoint[] = [];
    for (let i = startIdx; i < endIdx; i++) {
      const iso = times[i];
      if (!iso) continue;

      const usAqi = Math.round(rawAqi[i] ?? 45);
      const pm25 = Number((rawPm25[i] ?? 12).toFixed(1));
      const pm10 = Number((rawPm10[i] ?? 24).toFixed(1));
      const no2 = Number((rawNo2[i] ?? 15).toFixed(1));
      const ozone = Number((rawOzone[i] ?? 45).toFixed(1));
      const aod = Number((rawAod[i] ?? 0.2).toFixed(2));
      const temperature = Number((rawTemp[i] ?? 20).toFixed(1));
      const precipitation = Number((rawPrecip[i] ?? 0).toFixed(1));
      const windSpeed = Number((rawWindSpd[i] ?? 10).toFixed(1));
      const windDirection = Math.round(rawWindDir[i] ?? 0);
      const windCompass = getWindCompass(windDirection);

      const dispersionRisk: ForecastHourlyPoint["dispersionRisk"] =
        windSpeed < 7 && precipitation < 0.2
          ? "HIGH"
          : windSpeed < 14
          ? "MODERATE"
          : "LOW";

      const dateObj = new Date(iso);
      const label =
        horizon === "24h"
          ? dateObj.toLocaleTimeString("en-US", {
              hour: "numeric",
              hour12: true,
            })
          : dateObj.toLocaleDateString("en-US", {
              weekday: "short",
              hour: "numeric",
            });

      const dayLabel = dateObj.toLocaleDateString("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
      });

      hourlyAll.push({
        isoTime: iso,
        label,
        dayLabel,
        usAqi,
        pm2_5: pm25,
        pm10,
        no2,
        ozone,
        aod,
        temperature,
        precipitation,
        windSpeed,
        windDirection,
        windCompass,
        dispersionRisk,
      });
    }

    // Build 5-day daily summaries from all available forecast hours (up to 120h)
    const dailyMap = new Map<string, ForecastHourlyPoint[]>();
    const fullEndIdx = Math.min(times.length, startIdx + 120);
    for (let i = startIdx; i < fullEndIdx; i++) {
      const iso = times[i];
      if (!iso) continue;
      const dateKey = iso.slice(0, 10);
      const pt: ForecastHourlyPoint =
        hourlyAll.find((p) => p.isoTime === iso) || {
          isoTime: iso,
          label: iso.slice(11, 16),
          dayLabel: dateKey,
          usAqi: Math.round(rawAqi[i] ?? 45),
          pm2_5: Number((rawPm25[i] ?? 12).toFixed(1)),
          pm10: Number((rawPm10[i] ?? 24).toFixed(1)),
          no2: Number((rawNo2[i] ?? 15).toFixed(1)),
          ozone: Number((rawOzone[i] ?? 45).toFixed(1)),
          aod: Number((rawAod[i] ?? 0.2).toFixed(2)),
          temperature: Number((rawTemp[i] ?? 20).toFixed(1)),
          precipitation: Number((rawPrecip[i] ?? 0).toFixed(1)),
          windSpeed: Number((rawWindSpd[i] ?? 10).toFixed(1)),
          windDirection: Math.round(rawWindDir[i] ?? 0),
          windCompass: getWindCompass(Math.round(rawWindDir[i] ?? 0)),
          dispersionRisk: "MODERATE",
        };
      const arr = dailyMap.get(dateKey) || [];
      arr.push(pt);
      dailyMap.set(dateKey, arr);
    }

    const dailySummaries: DailyForecastSummary[] = Array.from(dailyMap.entries())
      .slice(0, 5)
      .map(([date, pts], idx) => {
        const aqis = pts.map((p) => p.usAqi);
        const minAqi = Math.min(...aqis);
        const maxAqi = Math.max(...aqis);
        const avgAqi = Math.round(aqis.reduce((a, b) => a + b, 0) / aqis.length);
        const peakPm25 = Number(Math.max(...pts.map((p) => p.pm2_5)).toFixed(1));
        const avgWindSpeed = Number(
          (pts.reduce((a, p) => a + p.windSpeed, 0) / pts.length).toFixed(1)
        );
        const totalPrecip = Number(
          pts.reduce((a, p) => a + p.precipitation, 0).toFixed(1)
        );

        const maxPm25Ratio = Math.max(...pts.map((p) => p.pm2_5 / 15));
        const maxPm10Ratio = Math.max(...pts.map((p) => p.pm10 / 45));
        const maxNo2Ratio = Math.max(...pts.map((p) => p.no2 / 25));
        const maxO3Ratio = Math.max(...pts.map((p) => p.ozone / 100));

        let dominantPollutant = "PM2.5";
        let topRatio = maxPm25Ratio;
        if (maxPm10Ratio > topRatio) {
          topRatio = maxPm10Ratio;
          dominantPollutant = "PM10";
        }
        if (maxO3Ratio > topRatio) {
          topRatio = maxO3Ratio;
          dominantPollutant = "O₃";
        }
        if (maxNo2Ratio > topRatio) {
          dominantPollutant = "NO₂";
        }

        const cat = getAQICategory(maxAqi);
        const dateObj = new Date(`${date}T12:00:00`);
        const dayName =
          idx === 0
            ? "Today"
            : idx === 1
            ? "Tomorrow"
            : dateObj.toLocaleDateString("en-US", { weekday: "short" });

        return {
          date,
          dayName,
          minAqi,
          avgAqi,
          maxAqi,
          peakPm25,
          dominantPollutant,
          avgWindSpeed,
          totalPrecip,
          categoryLabel: cat.label,
          categoryColor: cat.color,
        };
      });

    const summary = this.computeSummary(hourlyAll);

    // Downsample points for smooth chart rendering
    const step = horizon === "24h" ? 1 : 3;
    const chartPoints = hourlyAll.filter((_, idx) => idx % step === 0);

    const resolvedName =
      locationName || `Sector [${roundedLat.toFixed(2)}°, ${roundedLng.toFixed(2)}°]`;

    const aiOutlook = await generateForecastOutlook({
      locationName: resolvedName,
      horizon,
      summary,
      dailySummaries,
    });

    const result: PollutionForecastResult = {
      latitude: roundedLat,
      longitude: roundedLng,
      locationName: resolvedName,
      horizon,
      points: chartPoints,
      dailySummaries,
      summary,
      aiOutlook,
      cached: false,
      updatedAt: new Date().toISOString(),
    };

    await firebaseCache.set(cacheKey, result, 15);
    return result;
  }

  private computeSummary(points: ForecastHourlyPoint[]): PollutionForecastSummary {
    if (points.length === 0) {
      return {
        currentAqi: 50,
        avgAqi: 50,
        peakAqi: 50,
        peakTime: "N/A",
        minAqi: 50,
        bestWindowLabel: "N/A",
        whoExceedanceHours: 0,
        totalForecastHours: 0,
        stagnationHours: 0,
        trajectory: "STEADY",
      };
    }

    const currentAqi = points[0].usAqi;
    const avgAqi = Math.round(
      points.reduce((sum, p) => sum + p.usAqi, 0) / points.length
    );

    let peakPt = points[0];
    let minPt = points[0];
    let whoExceedanceHours = 0;
    let stagnationHours = 0;

    for (const p of points) {
      if (p.usAqi > peakPt.usAqi) peakPt = p;
      if (p.usAqi < minPt.usAqi) minPt = p;
      if (p.pm2_5 > 15) whoExceedanceHours++;
      if (p.windSpeed < 8) stagnationHours++;
    }

    // Best consecutive 3-hour clean-air window
    let bestStartIdx = 0;
    let bestWindowAvg = Infinity;
    const windowSize = Math.min(3, points.length);
    for (let i = 0; i <= points.length - windowSize; i++) {
      let winSum = 0;
      for (let j = 0; j < windowSize; j++) {
        winSum += points[i + j].usAqi;
      }
      const winAvg = winSum / windowSize;
      if (winAvg < bestWindowAvg) {
        bestWindowAvg = winAvg;
        bestStartIdx = i;
      }
    }

    const winStart = points[bestStartIdx];
    const winEnd = points[Math.min(points.length - 1, bestStartIdx + windowSize - 1)];
    const bestWindowLabel =
      winStart.label === winEnd.label
        ? winStart.label
        : `${winStart.label} – ${winEnd.label}`;

    // Determine trajectory
    const third = Math.max(1, Math.floor(points.length / 3));
    const startAvg =
      points.slice(0, third).reduce((a, b) => a + b.usAqi, 0) / third;
    const endSlice = points.slice(-third);
    const endAvg =
      endSlice.reduce((a, b) => a + b.usAqi, 0) / endSlice.length;
    const spread = peakPt.usAqi - minPt.usAqi;

    let trajectory: ForecastTrajectory = "STEADY";
    if (endAvg <= startAvg - 10) trajectory = "IMPROVING";
    else if (endAvg >= startAvg + 10) trajectory = "WORSENING";
    else if (spread >= 45) trajectory = "VOLATILE";

    return {
      currentAqi,
      avgAqi,
      peakAqi: peakPt.usAqi,
      peakTime: peakPt.label,
      minAqi: minPt.usAqi,
      bestWindowLabel,
      whoExceedanceHours,
      totalForecastHours: points.length,
      stagnationHours,
      trajectory,
    };
  }
}

export const pollutionForecastProvider = new PollutionForecastProvider();
