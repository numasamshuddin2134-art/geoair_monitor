"use client";

import React, { useState, useEffect, useCallback } from "react";
import { EnvironmentalProfile } from "@/lib/types/environmental";
import {
  AtmosphericClarity,
  DetectedSatelliteFeature,
  SatelliteBand,
  SatelliteSnapshotResponse,
} from "@/lib/types/satellite";
import { SATELLITE_BANDS } from "@/lib/providers/satellite";
import { useAppStore } from "@/lib/stores/useAppStore";
import {
  Satellite,
  Sparkles,
  RefreshCw,
  Eye,
  Cloud,
  Flame,
  Wind,
  Layers,
  AlertTriangle,
  CheckCircle2,
  Globe,
  Loader2,
  Sun,
  Compass,
} from "lucide-react";

interface SatelliteAnalysisTabProps {
  profile: EnvironmentalProfile;
  polygon?: number[][] | null;
}

export const SatelliteAnalysisTab: React.FC<SatelliteAnalysisTabProps> = ({
  profile,
  polygon,
}) => {
  const {
    layers,
    toggleLayer,
    satelliteBand,
    setSatelliteBand,
    satelliteDaysAgo,
    setSatelliteDaysAgo,
  } = useAppStore();

  const [band, setBand] = useState<SatelliteBand>(satelliteBand);
  const [daysAgo, setDaysAgo] = useState<number>(satelliteDaysAgo);
  const [snapshot, setSnapshot] = useState<SatelliteSnapshotResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [overlayMix, setOverlayMix] = useState<number>(85);

  const runAnalysis = useCallback(
    async (forceRefresh: boolean = false) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch("/api/satellite/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            lat: profile.location.latitude,
            lng: profile.location.longitude,
            locationName: profile.location.name,
            polygon: polygon || null,
            band,
            daysAgo,
            profile,
            forceRefresh,
          }),
        });

        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }

        const json = await res.json();
        setSnapshot(json.data);
      } catch (err: any) {
        console.error("[SatelliteAnalysisTab] Analysis failed:", err);
        setError("Unable to acquire orbital imagery pass for this sector.");
      } finally {
        setLoading(false);
      }
    },
    [
      profile.location.latitude,
      profile.location.longitude,
      profile.location.name,
      polygon,
      band,
      daysAgo,
      profile,
    ]
  );

  useEffect(() => {
    runAnalysis(false);
  }, [
    profile.location.latitude,
    profile.location.longitude,
    band,
    daysAgo,
  ]);

  const handleBandChange = (nextBand: SatelliteBand) => {
    setBand(nextBand);
    setSatelliteBand(nextBand);
  };

  const handleDaysChange = (nextDays: number) => {
    setDaysAgo(nextDays);
    setSatelliteDaysAgo(nextDays);
  };

  const handleSyncToGlobe = () => {
    setSatelliteBand(band);
    setSatelliteDaysAgo(daysAgo);
    if (!layers.satellite) {
      toggleLayer("satellite");
    }
  };

  const getClarityBadge = (clarity: AtmosphericClarity) => {
    switch (clarity) {
      case "CLEAR":
        return {
          label: "Clear Column",
          cls: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40",
        };
      case "LIGHT_HAZE":
        return {
          label: "Light Haze",
          cls: "bg-amber-500/20 text-amber-300 border-amber-500/40",
        };
      case "DENSE_HAZE_SMOKE":
        return {
          label: "Dense Smoke / Haze",
          cls: "bg-rose-500/20 text-rose-300 border-rose-500/40",
        };
      case "CLOUD_OBSCURED":
        return {
          label: "Cloud Obscured",
          cls: "bg-slate-700/60 text-slate-200 border-slate-600",
        };
    }
  };

  const getFeatureIcon = (type: DetectedSatelliteFeature["type"]) => {
    switch (type) {
      case "smoke_plume":
      case "thermal_anomaly":
        return <Flame className="w-3.5 h-3.5 text-rose-400 shrink-0" />;
      case "cloud_deck":
        return <Cloud className="w-3.5 h-3.5 text-slate-300 shrink-0" />;
      case "urban_heat":
        return <Sun className="w-3.5 h-3.5 text-amber-400 shrink-0" />;
      case "dust_corridor":
      case "haze_layer":
        return <Wind className="w-3.5 h-3.5 text-amber-300 shrink-0" />;
      default:
        return <Eye className="w-3.5 h-3.5 text-sky-400 shrink-0" />;
    }
  };

  const getSeverityBadge = (severity: DetectedSatelliteFeature["severity"]) => {
    if (severity === "high")
      return "bg-rose-500/20 text-rose-300 border-rose-500/40";
    if (severity === "moderate")
      return "bg-amber-500/20 text-amber-300 border-amber-500/40";
    return "bg-emerald-500/20 text-emerald-300 border-emerald-500/40";
  };

  const bandMeta = SATELLITE_BANDS[band];

  return (
    <div className="space-y-3 text-xs">
      {/* Spectral Band Selector */}
      <div className="p-2.5 bg-slate-950/60 border border-slate-800 rounded-xl space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300 uppercase tracking-wider">
            <Satellite className="w-3.5 h-3.5 text-sky-400" />
            <span>Orbital Spectral Band</span>
          </div>
          <button
            onClick={handleSyncToGlobe}
            title="Apply this orbital layer to the 3D globe"
            className={`px-2 py-0.5 rounded text-[10px] font-medium border flex items-center gap-1 transition-colors ${
              layers.satellite && satelliteBand === band
                ? "bg-sky-500/20 border-sky-400/50 text-sky-300"
                : "bg-slate-900 border-slate-700 text-slate-300 hover:text-white hover:border-slate-600"
            }`}
          >
            <Globe className="w-3 h-3" />
            <span>
              {layers.satellite && satelliteBand === band
                ? "On Globe"
                : "Project on Globe"}
            </span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {(Object.keys(SATELLITE_BANDS) as SatelliteBand[]).map((key) => {
            const meta = SATELLITE_BANDS[key];
            const active = band === key;
            return (
              <button
                key={key}
                onClick={() => handleBandChange(key)}
                className={`p-2 rounded-lg border text-left transition-colors ${
                  active
                    ? "bg-sky-500/15 border-sky-400/60 text-white"
                    : "bg-slate-900/60 border-slate-800 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                }`}
              >
                <div className="font-semibold text-[11px] truncate">
                  {meta.shortName}
                </div>
                <div className="text-[9px] text-slate-400 truncate mt-0.5">
                  {meta.sensor}
                </div>
              </button>
            );
          })}
        </div>

        {/* Pass Recency + Refresh */}
        <div className="flex items-center justify-between pt-1 border-t border-slate-800/80">
          <div className="flex items-center gap-1">
            <span className="text-[10px] text-slate-400 mr-1">Pass:</span>
            {[
              { label: "Latest", val: 0 },
              { label: "-3D", val: 3 },
              { label: "-7D", val: 7 },
            ].map((opt) => (
              <button
                key={opt.val}
                onClick={() => handleDaysChange(opt.val)}
                disabled={band === "mapbox_hq"}
                className={`px-2 py-0.5 rounded text-[10px] font-mono-data border transition-colors ${
                  daysAgo === opt.val && band !== "mapbox_hq"
                    ? "bg-slate-800 border-slate-600 text-white font-semibold"
                    : "bg-slate-900/50 border-slate-800 text-slate-400 hover:text-white disabled:opacity-40"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            onClick={() => runAnalysis(true)}
            disabled={loading}
            title="Re-acquire & Re-analyze Orbital Pass"
            className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white text-[10px] flex items-center gap-1 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? "animate-spin" : ""}`} />
            <span>Scan</span>
          </button>
        </div>
      </div>

      {/* Orbital Imagery Viewport */}
      <div className="bg-slate-950 border border-slate-800 rounded-xl overflow-hidden">
        <div className="relative w-full aspect-[16/10] bg-slate-900 flex items-center justify-center overflow-hidden">
          {loading && !snapshot && (
            <div className="flex flex-col items-center gap-2 text-slate-400">
              <Loader2 className="w-6 h-6 animate-spin text-sky-400" />
              <span className="text-[11px]">
                Downlinking {bandMeta.shortName} orbital frame...
              </span>
            </div>
          )}

          {error && !loading && (
            <div className="p-4 text-center space-y-2">
              <AlertTriangle className="w-6 h-6 text-amber-400 mx-auto" />
              <div className="text-[11px] text-slate-300">{error}</div>
              <button
                onClick={() => runAnalysis(true)}
                className="px-3 py-1 bg-slate-800 hover:bg-slate-700 text-white rounded text-[11px] border border-slate-700"
              >
                Retry Downlink
              </button>
            </div>
          )}

          {snapshot?.imageDataUrl && (
            <>
              {/* Optical Reference Underlay (when secondary optical pass is available) */}
              {snapshot.secondaryImageUrl && (
                <img
                  src={snapshot.secondaryImageUrl}
                  alt="High-resolution optical satellite reference"
                  className="absolute inset-0 w-full h-full object-cover"
                />
              )}

              {/* Active Spectral / Optical Layer */}
              <img
                src={snapshot.imageDataUrl}
                alt={`${snapshot.bandName} over ${profile.location.name}`}
                className="relative w-full h-full object-cover transition-opacity duration-200"
                style={{
                  opacity: snapshot.secondaryImageUrl ? overlayMix / 100 : 1,
                }}
              />

              {/* Subtle HUD Crosshair Overlay */}
              <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                <div className="w-10 h-10 border border-sky-400/50 rounded-full relative">
                  <div className="absolute top-1/2 left-0 right-0 h-px bg-sky-400/40" />
                  <div className="absolute left-1/2 top-0 bottom-0 w-px bg-sky-400/40" />
                </div>
              </div>

              {/* Top-left Sensor Stamp */}
              <div className="absolute top-2 left-2 px-2 py-0.5 bg-slate-950/80 backdrop-blur-md border border-slate-700/80 rounded text-[10px] font-mono-data text-slate-200 flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                <span>{snapshot.sensor}</span>
              </div>

              {/* Top-right Capture Timestamp */}
              <div className="absolute top-2 right-2 px-2 py-0.5 bg-slate-950/80 backdrop-blur-md border border-slate-700/80 rounded text-[10px] font-mono-data text-sky-300">
                {snapshot.captureDate}
              </div>

              {/* Bottom Bounding Box Footer */}
              <div className="absolute bottom-1.5 left-2 right-2 flex items-center justify-between text-[9px] font-mono-data text-slate-200 bg-slate-950/75 backdrop-blur-sm px-2 py-0.5 rounded border border-slate-800/80">
                <span>
                  SW {snapshot.bbox.minLat.toFixed(2)}°, {snapshot.bbox.minLng.toFixed(2)}°
                </span>
                <span>{snapshot.resolution}</span>
                <span>
                  NE {snapshot.bbox.maxLat.toFixed(2)}°, {snapshot.bbox.maxLng.toFixed(2)}°
                </span>
              </div>

              {loading && (
                <div className="absolute inset-0 bg-slate-950/60 backdrop-blur-[1px] flex items-center justify-center">
                  <div className="px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg flex items-center gap-2 text-[11px] text-white">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />
                    <span>Analyzing orbital frame...</span>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Blend Slider & Spectral Legend */}
        {(snapshot?.secondaryImageUrl || bandMeta.legend) && (
          <div className="p-2.5 border-t border-slate-800 bg-slate-900/70 space-y-2">
            {snapshot?.secondaryImageUrl && (
              <div className="flex items-center justify-between gap-2 text-[10px]">
                <span className="text-slate-400 flex items-center gap-1">
                  <Layers className="w-3 h-3 text-sky-400" />
                  <span>Optical Reference Blend</span>
                </span>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={overlayMix}
                    onChange={(e) => setOverlayMix(Number(e.target.value))}
                    aria-label="Blend spectral band over optical reference"
                    className="w-24 accent-sky-400 cursor-pointer"
                  />
                  <span className="font-mono-data text-slate-200 w-8 text-right">
                    {overlayMix}%
                  </span>
                </div>
              </div>
            )}

            {bandMeta.legend && (
              <div className="flex items-center justify-between gap-1 pt-0.5">
                {bandMeta.legend.map((stop) => (
                  <div key={stop.label} className="flex items-center gap-1">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: stop.color }}
                    />
                    <span className="text-[9px] font-mono-data text-slate-300">
                      {stop.label}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Spectral Metrics & Vision AI Synthesis */}
      {snapshot?.analysis && (
        <div className="space-y-2.5">
          {/* Quantitative Column Metrics */}
          <div className="grid grid-cols-2 gap-2">
            <div className="p-2.5 bg-slate-900/70 border border-slate-800 rounded-lg space-y-1">
              <div className="flex items-center justify-between text-[10px] text-slate-400">
                <span>Cloud Cover Est.</span>
                <span className="font-mono-data font-bold text-white">
                  {snapshot.analysis.cloudCoverEstimatePct}%
                </span>
              </div>
              <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-slate-300 rounded-full transition-[width] duration-500"
                  style={{ width: `${snapshot.analysis.cloudCoverEstimatePct}%` }}
                />
              </div>
            </div>

            <div className="p-2.5 bg-slate-900/70 border border-slate-800 rounded-lg space-y-1">
              <div className="flex items-center justify-between text-[10px] text-slate-400">
                <span>Haze / Smoke Index</span>
                <span className="font-mono-data font-bold text-amber-300">
                  {snapshot.analysis.hazeSmokeIndex}/100
                </span>
              </div>
              <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-[width] duration-500 ${
                    snapshot.analysis.hazeSmokeIndex > 65
                      ? "bg-rose-500"
                      : snapshot.analysis.hazeSmokeIndex > 35
                      ? "bg-amber-400"
                      : "bg-emerald-400"
                  }`}
                  style={{ width: `${snapshot.analysis.hazeSmokeIndex}%` }}
                />
              </div>
            </div>
          </div>

          {/* Vision AI Intelligence Card */}
          <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-xl space-y-2.5">
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <div className="p-1.5 bg-slate-800/80 border border-slate-700 rounded-md">
                  <Sparkles className="w-3.5 h-3.5 text-sky-400" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-white">
                    Orbital Vision Analysis
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {snapshot.analysis.analysisMode === "gemini_vision"
                      ? "Multimodal Gemini Vision + Telemetry"
                      : "Telemetry-Assisted Orbital Synthesis"}
                  </div>
                </div>
              </div>

              <span
                className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${
                  getClarityBadge(snapshot.analysis.atmosphericClarity).cls
                }`}
              >
                {getClarityBadge(snapshot.analysis.atmosphericClarity).label}
              </span>
            </div>

            {/* Dominant Land Cover */}
            <div className="flex items-center justify-between text-[11px] bg-slate-900/80 px-2.5 py-1.5 rounded-lg border border-slate-800/80">
              <span className="text-slate-400">Surface Classification</span>
              <span className="font-semibold text-sky-300">
                {snapshot.analysis.dominantSurfaceClass}
              </span>
            </div>

            {/* Summary */}
            <p className="text-xs text-slate-200 leading-relaxed">
              {snapshot.analysis.summary}
            </p>

            {/* Detected Visual Features */}
            {snapshot.analysis.detectedFeatures.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                  Detected Orbital Signatures
                </div>
                {snapshot.analysis.detectedFeatures.map((feat, idx) => (
                  <div
                    key={idx}
                    className="p-2 bg-slate-900/70 border border-slate-800 rounded-lg flex items-start gap-2"
                  >
                    <div className="mt-0.5">{getFeatureIcon(feat.type)}</div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2 mb-0.5">
                        <span className="text-[11px] font-semibold text-white capitalize">
                          {feat.type.replace(/_/g, " ")}
                        </span>
                        <span
                          className={`text-[9px] font-semibold uppercase px-1.5 py-0.2 rounded border ${getSeverityBadge(
                            feat.severity
                          )}`}
                        >
                          {feat.severity}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-300 leading-snug">
                        {feat.description}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Plume Dispersion & Ground Correlation */}
            <div className="p-2.5 bg-slate-900/50 border border-slate-800/70 rounded-lg space-y-1.5 text-[11px]">
              <div className="flex items-center gap-1.5 text-[10px] font-semibold text-sky-300 uppercase tracking-wider">
                <Compass className="w-3.5 h-3.5" />
                <span>Dispersion & Ground Cross-Check</span>
              </div>
              <p className="text-slate-300 leading-relaxed">
                {snapshot.analysis.plumeDispersionNote}
              </p>
              <p className="text-slate-400 leading-relaxed border-t border-slate-800/60 pt-1.5">
                {snapshot.analysis.groundCorrelation}
              </p>
            </div>

            {/* Recommendations */}
            {snapshot.analysis.recommendations.length > 0 && (
              <div className="p-2.5 bg-slate-900/70 border border-slate-800 rounded-lg space-y-1">
                <div className="text-[10px] font-semibold text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Remote-Sensing Protocol</span>
                </div>
                <ul className="space-y-1 text-[11px] text-slate-300">
                  {snapshot.analysis.recommendations.map((rec, idx) => (
                    <li key={idx} className="flex items-start gap-1.5">
                      <span className="text-emerald-400 shrink-0">•</span>
                      <span>{rec}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Footer */}
            <div className="flex items-center justify-between pt-1.5 border-t border-slate-800/60 text-[10px] text-slate-400 font-mono-data">
              <span>
                Confidence:{" "}
                <strong className="text-white">
                  {snapshot.analysis.confidenceScore}%
                </strong>
              </span>
              <span>{snapshot.cached ? "CACHED PASS" : "LIVE ORBITAL PASS"}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
