"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  AreaChart,
  Area,
  Bar,
  ComposedChart,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from "recharts";
import {
  ForecastHorizon,
  ForecastTrajectory,
  PollutionForecastResult,
} from "@/lib/types/forecast";
import {
  CalendarClock,
  TrendingDown,
  TrendingUp,
  Minus,
  Activity,
  Wind,
  CloudRain,
  Sparkles,
  RefreshCw,
  Loader2,
  AlertTriangle,
  Clock,
  ShieldCheck,
} from "lucide-react";

interface ForecastPanelProps {
  lat: number;
  lng: number;
  locationName?: string;
}

export const ForecastPanel: React.FC<ForecastPanelProps> = ({
  lat,
  lng,
  locationName,
}) => {
  const [horizon, setHorizon] = useState<ForecastHorizon>("72h");
  const [metric, setMetric] = useState<"aqi" | "pm" | "gases" | "meteo">("aqi");
  const [data, setData] = useState<PollutionForecastResult | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchForecast = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const nameParam = locationName
        ? `&name=${encodeURIComponent(locationName)}`
        : "";
      const res = await fetch(
        `/api/forecast?lat=${lat}&lng=${lng}&horizon=${horizon}${nameParam}`
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      setData(json.data);
    } catch (err) {
      console.error("[ForecastPanel] Error:", err);
      setError("Unable to load atmospheric dispersion forecast.");
    } finally {
      setLoading(false);
    }
  }, [lat, lng, horizon, locationName]);

  useEffect(() => {
    fetchForecast();
  }, [fetchForecast]);

  const getTrajectoryBadge = (traj: ForecastTrajectory) => {
    switch (traj) {
      case "IMPROVING":
        return {
          label: "Improving",
          cls: "text-emerald-400",
          icon: <TrendingDown className="w-3.5 h-3.5 text-emerald-400" />,
        };
      case "WORSENING":
        return {
          label: "Worsening",
          cls: "text-rose-400",
          icon: <TrendingUp className="w-3.5 h-3.5 text-rose-400" />,
        };
      case "VOLATILE":
        return {
          label: "Volatile",
          cls: "text-amber-400",
          icon: <Activity className="w-3.5 h-3.5 text-amber-400" />,
        };
      default:
        return {
          label: "Steady",
          cls: "text-slate-300",
          icon: <Minus className="w-3.5 h-3.5 text-slate-400" />,
        };
    }
  };

  const CustomTooltip = ({ active, payload }: any) => {
    if (!active || !payload || payload.length === 0) return null;
    const pt = payload[0]?.payload;
    if (!pt) return null;

    return (
      <div className="bg-slate-900/95 border border-slate-700/80 p-2.5 rounded-lg shadow-xl text-xs font-mono-data space-y-1">
        <div className="text-[11px] text-slate-300 font-sans font-semibold border-b border-slate-800 pb-1">
          {pt.dayLabel} • {pt.label}
        </div>
        {payload.map((entry: any, idx: number) => (
          <div key={idx} className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-1.5 text-slate-300 font-sans">
              <span
                className="w-2 h-2 rounded-full"
                style={{ backgroundColor: entry.color }}
              />
              {entry.name}:
            </span>
            <strong className="text-white">{entry.value}</strong>
          </div>
        ))}
        <div className="pt-1 border-t border-slate-800 text-[10px] text-slate-400 flex items-center justify-between gap-3">
          <span>
            Wind: {pt.windSpeed} km/h {pt.windCompass}
          </span>
          <span>Rain: {pt.precipitation} mm</span>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-3 font-sans text-xs">
      {/* Top Controls: Horizon & Refresh */}
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800">
        <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800">
          {(
            [
              { id: "24h", label: "24H" },
              { id: "72h", label: "72H" },
              { id: "120h", label: "5-Day" },
            ] as const
          ).map((h) => (
            <button
              key={h.id}
              onClick={() => setHorizon(h.id)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-mono-data font-medium transition-colors ${
                horizon === h.id
                  ? "bg-white text-slate-950 font-semibold shadow-sm"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              {h.label}
            </button>
          ))}
        </div>

        <button
          onClick={fetchForecast}
          disabled={loading}
          title="Refresh Forecast Model"
          className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white text-[11px] flex items-center gap-1.5 transition-colors disabled:opacity-50"
        >
          <RefreshCw className={`w-3 h-3 ${loading ? "animate-spin" : ""}`} />
          <span>Sync Model</span>
        </button>
      </div>

      {/* Loading State */}
      {loading && !data && (
        <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-400">
          <Loader2 className="w-6 h-6 animate-spin text-sky-400" />
          <span>Running 120-hour atmospheric dispersion model...</span>
        </div>
      )}

      {/* Error State */}
      {error && !loading && (
        <div className="p-4 bg-rose-950/20 border border-rose-900/40 rounded-xl text-center space-y-2">
          <AlertTriangle className="w-6 h-6 text-rose-400 mx-auto" />
          <div className="text-slate-300">{error}</div>
          <button
            onClick={fetchForecast}
            className="px-3 py-1 bg-slate-800 hover:bg-slate-700 text-white rounded border border-slate-700"
          >
            Retry Forecast
          </button>
        </div>
      )}

      {/* Loaded Forecast */}
      {data && (
        <>
          {/* KPI Strip */}
          <div className="grid grid-cols-2 gap-2">
            <div className="p-2.5 bg-slate-950/60 border border-slate-800/80 rounded-lg">
              <div className="text-[10px] text-slate-400 uppercase tracking-wider">
                Peak Projected AQI
              </div>
              <div className="flex items-baseline justify-between mt-0.5">
                <span
                  className={`text-lg font-bold font-mono-data ${
                    data.summary.peakAqi > 150
                      ? "text-rose-400"
                      : data.summary.peakAqi > 100
                      ? "text-amber-400"
                      : "text-emerald-400"
                  }`}
                >
                  {data.summary.peakAqi}
                </span>
                <span className="text-[10px] text-slate-400 truncate max-w-[95px]">
                  {data.summary.peakTime}
                </span>
              </div>
            </div>

            <div className="p-2.5 bg-slate-950/60 border border-slate-800/80 rounded-lg">
              <div className="text-[10px] text-slate-400 uppercase tracking-wider">
                Trajectory ({horizon.toUpperCase()})
              </div>
              <div className="flex items-center justify-between mt-1">
                <div className="flex items-center gap-1.5 font-semibold">
                  {getTrajectoryBadge(data.summary.trajectory).icon}
                  <span className={getTrajectoryBadge(data.summary.trajectory).cls}>
                    {getTrajectoryBadge(data.summary.trajectory).label}
                  </span>
                </div>
                <span className="text-[10px] font-mono-data text-slate-400">
                  Avg {data.summary.avgAqi}
                </span>
              </div>
            </div>

            <div className="p-2.5 bg-slate-950/60 border border-slate-800/80 rounded-lg">
              <div className="text-[10px] text-slate-400 uppercase tracking-wider flex items-center gap-1">
                <ShieldCheck className="w-3 h-3 text-emerald-400" />
                <span>Best Clean Window</span>
              </div>
              <div className="text-[11px] font-semibold text-emerald-300 mt-0.5 truncate">
                {data.summary.bestWindowLabel}
              </div>
              <div className="text-[10px] font-mono-data text-slate-400">
                Min AQI {data.summary.minAqi}
              </div>
            </div>

            <div className="p-2.5 bg-slate-950/60 border border-slate-800/80 rounded-lg">
              <div className="text-[10px] text-slate-400 uppercase tracking-wider flex items-center gap-1">
                <Clock className="w-3 h-3 text-amber-400" />
                <span>WHO PM2.5 Exceedance</span>
              </div>
              <div className="text-base font-bold font-mono-data text-white mt-0.5">
                {data.summary.whoExceedanceHours}
                <span className="text-[10px] font-normal text-slate-400 ml-1">
                  / {data.summary.totalForecastHours} hrs
                </span>
              </div>
            </div>
          </div>

          {/* Metric Selector Tabs */}
          <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800 text-[11px] overflow-x-auto">
            {[
              { id: "aqi", label: "US AQI" },
              { id: "pm", label: "PM2.5 / PM10" },
              { id: "gases", label: "O₃ & NO₂" },
              { id: "meteo", label: "Wind & Rain" },
            ].map((m) => (
              <button
                key={m.id}
                onClick={() => setMetric(m.id as any)}
                className={`flex-1 px-2 py-1 rounded-md font-medium whitespace-nowrap transition-colors ${
                  metric === m.id
                    ? "bg-slate-800 text-white font-semibold"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {/* Interactive Forecast Chart */}
          <div className="p-2.5 bg-slate-950/60 border border-slate-800 rounded-xl">
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                {metric === "meteo" ? (
                  <ComposedChart
                    data={data.points}
                    margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="windGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                        <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <XAxis
                      dataKey="label"
                      stroke="#475569"
                      fontSize={9}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      stroke="#475569"
                      fontSize={9}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip content={<CustomTooltip />} />
                    <ReferenceLine
                      y={8}
                      stroke="#f59e0b"
                      strokeDasharray="3 3"
                      label={{
                        value: "Stagnation (<8 km/h)",
                        fill: "#f59e0b",
                        fontSize: 9,
                        position: "insideTopRight",
                      }}
                    />
                    <Bar
                      dataKey="precipitation"
                      name="Rain (mm)"
                      fill="#38bdf8"
                      radius={[2, 2, 0, 0]}
                    />
                    <Area
                      type="monotone"
                      dataKey="windSpeed"
                      name="Wind (km/h)"
                      stroke="#10b981"
                      strokeWidth={2}
                      fillOpacity={1}
                      fill="url(#windGrad)"
                    />
                  </ComposedChart>
                ) : (
                  <AreaChart
                    data={data.points}
                    margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="fcAqiGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.4} />
                        <stop offset="95%" stopColor="#38bdf8" stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="fcPmGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.4} />
                        <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="fcOzoneGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.35} />
                        <stop offset="95%" stopColor="#f59e0b" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <XAxis
                      dataKey="label"
                      stroke="#475569"
                      fontSize={9}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      stroke="#475569"
                      fontSize={9}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip content={<CustomTooltip />} />

                    {metric === "aqi" && (
                      <>
                        <ReferenceLine
                          y={100}
                          stroke="#f59e0b"
                          strokeDasharray="3 3"
                          label={{
                            value: "Moderate (100)",
                            fill: "#f59e0b",
                            fontSize: 9,
                            position: "insideTopRight",
                          }}
                        />
                        <ReferenceLine
                          y={150}
                          stroke="#ef4444"
                          strokeDasharray="3 3"
                          label={{
                            value: "Unhealthy (150)",
                            fill: "#ef4444",
                            fontSize: 9,
                            position: "insideTopRight",
                          }}
                        />
                        <Area
                          type="monotone"
                          dataKey="usAqi"
                          name="Projected US AQI"
                          stroke="#38bdf8"
                          strokeWidth={2}
                          fillOpacity={1}
                          fill="url(#fcAqiGrad)"
                        />
                      </>
                    )}

                    {metric === "pm" && (
                      <>
                        <ReferenceLine
                          y={15}
                          stroke="#10b981"
                          strokeDasharray="3 3"
                          label={{
                            value: "WHO Limit (15 µg/m³)",
                            fill: "#10b981",
                            fontSize: 9,
                            position: "insideTopRight",
                          }}
                        />
                        <Area
                          type="monotone"
                          dataKey="pm2_5"
                          name="PM2.5 (µg/m³)"
                          stroke="#8b5cf6"
                          strokeWidth={2}
                          fillOpacity={1}
                          fill="url(#fcPmGrad)"
                        />
                        <Area
                          type="monotone"
                          dataKey="pm10"
                          name="PM10 (µg/m³)"
                          stroke="#06b6d4"
                          strokeWidth={1.5}
                          fillOpacity={0}
                        />
                      </>
                    )}

                    {metric === "gases" && (
                      <>
                        <Area
                          type="monotone"
                          dataKey="ozone"
                          name="O₃ (µg/m³)"
                          stroke="#f59e0b"
                          strokeWidth={2}
                          fillOpacity={1}
                          fill="url(#fcOzoneGrad)"
                        />
                        <Area
                          type="monotone"
                          dataKey="no2"
                          name="NO₂ (µg/m³)"
                          stroke="#f43f5e"
                          strokeWidth={1.5}
                          fillOpacity={0}
                        />
                      </>
                    )}
                  </AreaChart>
                )}
              </ResponsiveContainer>
            </div>
          </div>

          {/* 5-Day Daily Outlook */}
          <div className="p-3 bg-slate-950/60 border border-slate-800 rounded-xl space-y-2">
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-300 uppercase tracking-wider">
              <span className="flex items-center gap-1.5">
                <CalendarClock className="w-3.5 h-3.5 text-sky-400" />
                <span>5-Day Sector Outlook</span>
              </span>
              <span className="text-[10px] font-normal text-slate-400">
                Min – Max AQI
              </span>
            </div>

            <div className="space-y-1.5">
              {data.dailySummaries.map((day) => {
                const barWidth = Math.min(100, Math.max(12, (day.maxAqi / 250) * 100));
                return (
                  <div
                    key={day.date}
                    className="p-2 bg-slate-900/70 border border-slate-800/80 rounded-lg space-y-1"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-white w-16">
                          {day.dayName}
                        </span>
                        <span
                          className="text-[10px] px-1.5 py-0.2 rounded border font-medium"
                          style={{
                            color: day.categoryColor,
                            borderColor: `${day.categoryColor}55`,
                            backgroundColor: `${day.categoryColor}18`,
                          }}
                        >
                          {day.dominantPollutant}
                        </span>
                      </div>

                      <div className="flex items-center gap-3 font-mono-data text-[11px]">
                        <span className="text-slate-400 flex items-center gap-1">
                          <Wind className="w-3 h-3 text-emerald-400" />
                          {day.avgWindSpeed}
                        </span>
                        {day.totalPrecip > 0 && (
                          <span className="text-sky-300 flex items-center gap-0.5">
                            <CloudRain className="w-3 h-3" />
                            {day.totalPrecip}mm
                          </span>
                        )}
                        <span className="text-white font-semibold">
                          {day.minAqi}–{day.maxAqi}
                        </span>
                      </div>
                    </div>

                    <div className="w-full h-1 bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${barWidth}%`,
                          backgroundColor: day.categoryColor,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* AI Dispersion & Forecast Outlook Card */}
          <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-xl space-y-2.5">
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <div className="p-1.5 bg-slate-800/80 border border-slate-700 rounded-md">
                  <Sparkles className="w-3.5 h-3.5 text-sky-400" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-white">
                    AI Dispersion Outlook
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {data.aiOutlook.mode === "gemini"
                      ? "Gemini Atmospheric Forecast Brief"
                      : "Meteorological Dispersion Synthesis"}
                  </div>
                </div>
              </div>
              <span className="text-[10px] font-mono-data text-slate-400">
                {data.aiOutlook.confidenceScore}% conf
              </span>
            </div>

            <p className="text-xs text-slate-200 leading-relaxed">
              {data.aiOutlook.headline}
            </p>

            <div className="p-2 bg-slate-900/70 border border-slate-800 rounded-lg space-y-1 text-[11px]">
              <div className="text-[10px] font-semibold text-sky-300 uppercase tracking-wider">
                Meteorological Drivers
              </div>
              <p className="text-slate-300 leading-snug">
                {data.aiOutlook.dispersionDrivers}
              </p>
            </div>

            <div className="p-2 bg-slate-900/70 border border-slate-800 rounded-lg space-y-1 text-[11px]">
              <div className="text-[10px] font-semibold text-amber-400 uppercase tracking-wider">
                Peak Risk Window
              </div>
              <p className="text-slate-300 leading-snug">
                {data.aiOutlook.peakRiskWindow}
              </p>
            </div>

            <div className="p-2 bg-slate-900/70 border border-slate-800 rounded-lg space-y-1 text-[11px]">
              <div className="text-[10px] font-semibold text-emerald-400 uppercase tracking-wider">
                Timed Health & Operations Advisory
              </div>
              <p className="text-slate-300 leading-snug">
                {data.aiOutlook.advisory}
              </p>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
