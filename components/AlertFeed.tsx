"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { EnvironmentalProfile } from "@/lib/types/environmental";
import { AlertDispatchResult, AlertLocationSource, AlertSubscription } from "@/lib/types/alerts";
import { useAppStore } from "@/lib/stores/useAppStore";
import {
  getPushPermissionStatus,
  PushPermissionState,
  requestPushPermission,
  triggerBrowserPushNotification,
} from "@/lib/notifications/pushAlerts";
import {
  AlertTriangle,
  Flame,
  Wind,
  ShieldAlert,
  Thermometer,
  X,
  CheckCircle,
  Bell,
  Mail,
  BellRing,
  LocateFixed,
  Search,
  MapPin,
  Plus,
  Send,
  Trash2,
  Loader2,
  Check,
} from "lucide-react";

export interface AlertItem {
  id: string;
  severity: "critical" | "warning" | "advisory";
  title: string;
  description: string;
  threshold: string;
  timestamp: string;
  icon: any;
}

interface AlertFeedProps {
  isOpen: boolean;
  onClose: () => void;
  profile?: EnvironmentalProfile | null;
}

export function generateAlertsFromProfile(profile?: EnvironmentalProfile | null): AlertItem[] {
  if (!profile) return [];

  const alerts: AlertItem[] = [];
  const time = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  // 1. Critical AQI Alert
  if (profile.airQuality.usAqi > 200) {
    alerts.push({
      id: "aqi-critical",
      severity: "critical",
      title: "Severe Atmospheric Hazard",
      description: `Air Quality Index is ${profile.airQuality.usAqi} (${profile.airQuality.category.label}). High risk of acute respiratory distress. Avoid all outdoor activities.`,
      threshold: "AQI > 200",
      timestamp: time,
      icon: ShieldAlert,
    });
  } else if (profile.airQuality.usAqi > 150) {
    alerts.push({
      id: "aqi-unhealthy",
      severity: "warning",
      title: "Unhealthy Air Quality Exceedance",
      description: `AQI is ${profile.airQuality.usAqi}. General public may experience adverse health effects. Keep windows sealed.`,
      threshold: "AQI > 150",
      timestamp: time,
      icon: AlertTriangle,
    });
  }

  // 2. PM2.5 WHO Threshold Alert
  const pm25 = profile.airQuality.pollutants.pm2_5;
  if (pm25 && pm25.value > 55) {
    alerts.push({
      id: "pm25-spike",
      severity: "warning",
      title: "Elevated PM2.5 Fine Particulates",
      description: `PM2.5 concentration is ${pm25.value} µg/m³ (${pm25.percentageOfLimit}% of WHO 24h safety guideline). N95 mask recommended outdoors.`,
      threshold: "PM2.5 > 55 µg/m³",
      timestamp: time,
      icon: Wind,
    });
  }

  // 3. Thermal Fire Anomalies Alert
  if (profile.fires.count > 0) {
    alerts.push({
      id: "fires-active",
      severity: profile.fires.count > 5 ? "critical" : "warning",
      title: "Active Thermal Hotspots Detected",
      description: `NASA FIRMS VIIRS satellite identified ${profile.fires.count} thermal anomaly hotspot(s) in sector perimeter. Potential wildfire or industrial combustion.`,
      threshold: `${profile.fires.count} Hotspots (VIIRS)`,
      timestamp: time,
      icon: Flame,
    });
  }

  // 4. Extreme Wind Advisory
  if (profile.weather.windSpeed > 35) {
    alerts.push({
      id: "wind-high",
      severity: "advisory",
      title: "High Wind Dispersion Advisory",
      description: `Wind velocities measured at ${profile.weather.windSpeed} km/h (${profile.weather.windCompass}). Particulate transport rapid.`,
      threshold: "Wind > 35 km/h",
      timestamp: time,
      icon: Wind,
    });
  }

  // 5. Extreme Temperature Alert
  if (profile.weather.temperature > 40) {
    alerts.push({
      id: "temp-extreme",
      severity: "warning",
      title: "Extreme Thermal Heat Advisory",
      description: `Ambient surface temperature at ${profile.weather.temperature}°C (feels like ${profile.weather.apparentTemperature}°C). Risk of heat illness and heightened ground ozone formation.`,
      threshold: "Temp > 40°C",
      timestamp: time,
      icon: Thermometer,
    });
  }

  return alerts;
}

interface TargetLocationDraft {
  name: string;
  lat: number;
  lng: number;
  source: AlertLocationSource;
}

export const AlertFeed: React.FC<AlertFeedProps> = ({ isOpen, onClose, profile }) => {
  const { selectedPoint } = useAppStore();
  const [mainTab, setMainTab] = useState<"active" | "subscriptions">("active");
  const [filter, setFilter] = useState<"all" | "critical" | "warning">("all");

  // Subscriptions & Dispatch State
  const [subscriptions, setSubscriptions] = useState<AlertSubscription[]>([]);
  const [loadingSubs, setLoadingSubs] = useState<boolean>(false);
  const [pushStatus, setPushStatus] = useState<PushPermissionState>("default");

  // Form State
  const [emailInput, setEmailInput] = useState<string>("");
  const [aqiThreshold, setAqiThreshold] = useState<number>(100);
  const [emailEnabled, setEmailEnabled] = useState<boolean>(true);
  const [pushEnabled, setPushEnabled] = useState<boolean>(true);
  const [notifyOnFires, setNotifyOnFires] = useState<boolean>(true);
  const [targetLocation, setTargetLocation] = useState<TargetLocationDraft>({
    name: profile?.location.name || selectedPoint?.name || "New Delhi, India",
    lat: profile?.location.latitude ?? selectedPoint?.lat ?? 28.6139,
    lng: profile?.location.longitude ?? selectedPoint?.lng ?? 77.209,
    source: "selected",
  });

  // Location Search & GPS State
  const [locQuery, setLocQuery] = useState<string>("");
  const [locResults, setLocResults] = useState<
    Array<{ id: string; name: string; latitude: number; longitude: number; country?: string }>
  >([]);
  const [locSearching, setLocSearching] = useState<boolean>(false);
  const [gpsLoading, setGpsLoading] = useState<boolean>(false);

  // Action Feedback State
  const [savingRule, setSavingRule] = useState<boolean>(false);
  const [sendingSubId, setSendingSubId] = useState<string | null>(null);
  const [checkingAll, setCheckingAll] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(
    null
  );

  const lastPushedSectorKeyRef = useRef<string>("");

  const alerts = generateAlertsFromProfile(profile);
  const filtered = filter === "all" ? alerts : alerts.filter((a) => a.severity === filter);

  const fetchSubscriptions = useCallback(async () => {
    setLoadingSubs(true);
    try {
      const res = await fetch("/api/alerts/subscriptions");
      if (res.ok) {
        const json = await res.json();
        setSubscriptions(json.data || []);
      }
    } catch (e) {
      console.warn("Failed to load alert subscriptions:", e);
    } finally {
      setLoadingSubs(false);
    }
  }, []);

  useEffect(() => {
    setPushStatus(getPushPermissionStatus());
    fetchSubscriptions();
  }, [fetchSubscriptions]);

  // Keep default target location synced when user hasn't picked GPS/custom
  useEffect(() => {
    if (targetLocation.source === "selected") {
      const name = profile?.location.name || selectedPoint?.name;
      const lat = profile?.location.latitude ?? selectedPoint?.lat;
      const lng = profile?.location.longitude ?? selectedPoint?.lng;
      if (name && lat !== undefined && lng !== undefined) {
        setTargetLocation({ name, lat, lng, source: "selected" });
      }
    }
  }, [profile?.location.name, profile?.location.latitude, profile?.location.longitude, selectedPoint]);

  // Automatic browser push alert when active sector triggers alerts and push is enabled
  useEffect(() => {
    if (!profile || pushStatus !== "granted") return;
    const hasPushRule =
      subscriptions.length === 0 || subscriptions.some((s) => s.pushEnabled);
    if (!hasPushRule) return;

    const sectorAlerts = generateAlertsFromProfile(profile);
    if (sectorAlerts.length === 0) return;

    const key = `${profile.location.name}_${profile.airQuality.usAqi}_${profile.fires.count}`;
    if (lastPushedSectorKeyRef.current === key) return;
    lastPushedSectorKeyRef.current = key;

    const topAlert = sectorAlerts[0];
    triggerBrowserPushNotification({
      title: `GeoAir Alert • ${profile.location.name}`,
      body: `${topAlert.title} — AQI ${profile.airQuality.usAqi}. ${topAlert.description}`,
      tag: `geoair-${profile.location.latitude.toFixed(2)}-${profile.location.longitude.toFixed(2)}`,
    });
  }, [profile, pushStatus, subscriptions]);

  // Debounced location search for "Any Location"
  useEffect(() => {
    if (locQuery.trim().length < 2) {
      setLocResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      setLocSearching(true);
      try {
        const res = await fetch(`/api/geocode?q=${encodeURIComponent(locQuery.trim())}&limit=5`);
        if (res.ok) {
          const json = await res.json();
          setLocResults(json.results || []);
        }
      } catch {
        setLocResults([]);
      } finally {
        setLocSearching(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [locQuery]);

  const handleEnablePush = async () => {
    const next = await requestPushPermission();
    setPushStatus(next);
    if (next === "granted") {
      triggerBrowserPushNotification({
        title: "GeoAir Push Alerts Enabled",
        body: "You will now receive instant browser alerts when monitored sectors exceed thresholds.",
        tag: "geoair-push-enabled",
      });
      setFeedback({ type: "success", text: "Browser push notifications enabled." });
    } else if (next === "denied") {
      setFeedback({
        type: "error",
        text: "Push notifications are blocked in browser site settings.",
      });
    }
  };

  const handleUseCurrentGps = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setFeedback({ type: "error", text: "Geolocation is not supported by this browser." });
      return;
    }

    setGpsLoading(true);
    setFeedback(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        let name = `My Location [${lat.toFixed(2)}°, ${lng.toFixed(2)}°]`;

        try {
          const res = await fetch(`/api/geocode?lat=${lat}&lng=${lng}`);
          if (res.ok) {
            const json = await res.json();
            if (json.location?.name) {
              name = `${json.location.name} (Current GPS)`;
            }
          }
        } catch {
          // Keep fallback coordinate name
        }

        setTargetLocation({ name, lat, lng, source: "current_gps" });
        setGpsLoading(false);
        setFeedback({ type: "success", text: `Current GPS location locked: ${name}` });
      },
      (err) => {
        setGpsLoading(false);
        setFeedback({
          type: "error",
          text: err.message || "Unable to access current device location.",
        });
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleUseActiveSector = () => {
    const name = profile?.location.name || selectedPoint?.name || "Active Sector";
    const lat = profile?.location.latitude ?? selectedPoint?.lat ?? 28.6139;
    const lng = profile?.location.longitude ?? selectedPoint?.lng ?? 77.209;
    setTargetLocation({ name, lat, lng, source: "selected" });
    setFeedback(null);
  };

  const handleAddSubscription = async (sendImmediately: boolean) => {
    const trimmedEmail = emailInput.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setFeedback({ type: "error", text: "Please enter a valid email address." });
      return;
    }

    setSavingRule(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/alerts/subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: trimmedEmail,
          locationName: targetLocation.name,
          latitude: targetLocation.lat,
          longitude: targetLocation.lng,
          locationSource: targetLocation.source,
          aqiThreshold,
          emailEnabled,
          pushEnabled,
          notifyOnFires,
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Failed to save alert subscription");
      }

      const created: AlertSubscription = json.data;
      setSubscriptions((prev) => [created, ...prev]);

      if (sendImmediately) {
        const sendRes = await fetch("/api/alerts/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            subscriptionId: created.id,
            forceSend: true,
          }),
        });
        const sendJson = await sendRes.json();
        const result: AlertDispatchResult | undefined = sendJson.result;

        if (sendRes.ok && result?.sent) {
          setSubscriptions((prev) =>
            prev.map((s) =>
              s.id === created.id
                ? {
                    ...s,
                    lastNotifiedAt: new Date().toISOString(),
                    lastNotifiedAqi: result.evaluatedAqi,
                  }
                : s
            )
          );
          if (pushEnabled && pushStatus === "granted") {
            triggerBrowserPushNotification({
              title: `GeoAir Email Dispatched • ${created.locationName}`,
              body: `Live report (AQI ${result.evaluatedAqi}) sent to ${created.email}.`,
              tag: `geoair-sent-${created.id}`,
            });
          }
          setFeedback({
            type: "success",
            text: `Alert rule saved and email sent to ${created.email} via Resend (AQI ${result.evaluatedAqi}).`,
          });
        } else {
          setFeedback({
            type: "error",
            text: `Rule saved, but Resend email failed: ${sendJson.error || result?.error || "Check RESEND_API_KEY / sender verification."}`,
          });
        }
      } else {
        setFeedback({
          type: "success",
          text: `Alert rule saved for ${created.email} monitoring ${created.locationName}.`,
        });
      }
    } catch (err: any) {
      setFeedback({ type: "error", text: err?.message || "Unable to save alert rule." });
    } finally {
      setSavingRule(false);
    }
  };

  const handleToggleChannel = async (
    sub: AlertSubscription,
    field: "emailEnabled" | "pushEnabled"
  ) => {
    const nextVal = !sub[field];
    setSubscriptions((prev) =>
      prev.map((s) => (s.id === sub.id ? { ...s, [field]: nextVal } : s))
    );
    try {
      await fetch("/api/alerts/subscriptions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: sub.id, [field]: nextVal }),
      });
    } catch {
      // ignore transient errors
    }
  };

  const handleSendSingleNow = async (sub: AlertSubscription) => {
    setSendingSubId(sub.id);
    setFeedback(null);
    try {
      const res = await fetch("/api/alerts/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subscriptionId: sub.id, forceSend: true }),
      });
      const json = await res.json();
      const result: AlertDispatchResult | undefined = json.result;

      if (res.ok && result?.sent) {
        setSubscriptions((prev) =>
          prev.map((s) =>
            s.id === sub.id
              ? {
                  ...s,
                  lastNotifiedAt: new Date().toISOString(),
                  lastNotifiedAqi: result.evaluatedAqi,
                }
              : s
          )
        );
        if (sub.pushEnabled && pushStatus === "granted") {
          triggerBrowserPushNotification({
            title: `GeoAir Sector Report • ${sub.locationName}`,
            body: `AQI ${result.evaluatedAqi} • Email delivered to ${sub.email}.`,
            tag: `geoair-report-${sub.id}`,
          });
        }
        setFeedback({
          type: "success",
          text: `Email delivered to ${sub.email} for ${sub.locationName} (AQI ${result.evaluatedAqi}).`,
        });
      } else {
        setFeedback({
          type: "error",
          text: json.error || result?.error || "Failed to send email via Resend.",
        });
      }
    } catch {
      setFeedback({ type: "error", text: "Network error while dispatching email." });
    } finally {
      setSendingSubId(null);
    }
  };

  const handleCheckAllSubscriptions = async () => {
    if (subscriptions.length === 0) return;
    setCheckingAll(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/alerts/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ checkAll: true }),
      });
      const json = await res.json();
      const results: AlertDispatchResult[] = json.results || [];

      const sentCount = results.filter((r) => r.sent).length;
      const triggeredCount = results.filter((r) => r.triggered).length;
      const errors = results.filter((r) => r.error).map((r) => r.error);

      // Fire browser push for any triggered push-enabled subscription
      results.forEach((r) => {
        const sub = subscriptions.find((s) => s.id === r.subscriptionId);
        if (r.triggered && sub?.pushEnabled && pushStatus === "granted") {
          triggerBrowserPushNotification({
            title: `GeoAir Threshold Alert • ${r.locationName}`,
            body: `AQI ${r.evaluatedAqi} — ${r.reason || "Threshold exceeded"}`,
            tag: `geoair-check-${r.subscriptionId}`,
          });
        }
      });

      await fetchSubscriptions();

      if (errors.length > 0 && sentCount === 0) {
        setFeedback({ type: "error", text: `Dispatch error: ${errors[0]}` });
      } else {
        setFeedback({
          type: "success",
          text: `Evaluated ${results.length} rule(s): ${triggeredCount} triggered, ${sentCount} email(s) sent via Resend.`,
        });
      }
    } catch {
      setFeedback({ type: "error", text: "Failed to evaluate alert subscriptions." });
    } finally {
      setCheckingAll(false);
    }
  };

  const handleDeleteSub = async (id: string) => {
    setSubscriptions((prev) => prev.filter((s) => s.id !== id));
    try {
      await fetch(`/api/alerts/subscriptions?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
    } catch {
      // ignore
    }
  };

  // Unique emails previously added for quick selection chips
  const savedEmails = Array.from(new Set(subscriptions.map((s) => s.email)));

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-start justify-center pt-12 px-4 select-none animate-in fade-in duration-150">
      <div className="relative w-full max-w-2xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl p-4 sm:p-5 overflow-hidden flex flex-col max-h-[86vh]">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-slate-800 border border-slate-700 rounded-lg">
              <Bell className="w-4 h-4 text-sky-400" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white tracking-wide">
                Environmental Alerts & Notifications
              </h2>
              <div className="text-[11px] text-slate-400">
                {profile?.location.name || "Global Sector"} • {alerts.length} Active Notice(s) •{" "}
                {subscriptions.length} Email/Push Rule(s)
              </div>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Primary Mode Tabs */}
        <div className="flex items-center gap-2 py-2.5 border-b border-slate-800 text-xs">
          <button
            onClick={() => setMainTab("active")}
            className={`px-3 py-1.5 rounded-lg font-medium flex items-center gap-1.5 transition-colors ${
              mainTab === "active"
                ? "bg-white text-slate-950 font-semibold"
                : "bg-slate-950/50 text-slate-400 hover:text-white border border-slate-800"
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>Active Alerts ({alerts.length})</span>
          </button>

          <button
            onClick={() => setMainTab("subscriptions")}
            className={`px-3 py-1.5 rounded-lg font-medium flex items-center gap-1.5 transition-colors ${
              mainTab === "subscriptions"
                ? "bg-white text-slate-950 font-semibold"
                : "bg-slate-950/50 text-slate-400 hover:text-white border border-slate-800"
            }`}
          >
            <Mail className="w-3.5 h-3.5" />
            <span>Email & Push Alerts ({subscriptions.length})</span>
          </button>
        </div>

        {/* TAB 1: ACTIVE SECTOR ALERTS */}
        {mainTab === "active" && (
          <>
            <div className="flex items-center justify-between gap-2 py-2 border-b border-slate-800 text-xs">
              <div className="flex items-center gap-1.5">
                {(["all", "critical", "warning"] as const).map((lvl) => (
                  <button
                    key={lvl}
                    onClick={() => setFilter(lvl)}
                    className={`px-3 py-1 rounded-md font-medium capitalize transition-colors ${
                      filter === lvl
                        ? "bg-slate-800 text-white font-semibold"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>

              <button
                onClick={() => setMainTab("subscriptions")}
                className="px-2.5 py-1 bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/40 rounded-md text-[11px] font-medium flex items-center gap-1.5 transition-colors"
              >
                <Mail className="w-3 h-3" />
                <span>Configure Email / Push</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto py-2.5 space-y-2.5">
              {filtered.length === 0 ? (
                <div className="py-12 text-center text-slate-400 text-xs space-y-2">
                  <CheckCircle className="w-8 h-8 text-emerald-400 mx-auto" />
                  <div className="font-semibold text-white">No Active Alerts In This Sector</div>
                  <p className="text-[11px] text-slate-500">
                    All environmental parameters within nominal thresholds.
                  </p>
                </div>
              ) : (
                filtered.map((alert) => {
                  const Icon = alert.icon;
                  return (
                    <div
                      key={alert.id}
                      className={`p-3 rounded-xl border flex items-start gap-3 transition-colors ${
                        alert.severity === "critical"
                          ? "bg-rose-950/20 border-rose-900/40"
                          : alert.severity === "warning"
                          ? "bg-amber-950/20 border-amber-900/40"
                          : "bg-slate-900/60 border-slate-800"
                      }`}
                    >
                      <div
                        className={`p-2 rounded-lg mt-0.5 shrink-0 ${
                          alert.severity === "critical"
                            ? "bg-rose-900/40 text-rose-300"
                            : alert.severity === "warning"
                            ? "bg-amber-900/40 text-amber-300"
                            : "bg-slate-800 text-slate-300"
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-white truncate">
                            {alert.title}
                          </span>
                          <span
                            className={`text-[9px] font-semibold uppercase px-1.5 py-0.5 rounded ${
                              alert.severity === "critical"
                                ? "bg-rose-500/20 text-rose-300 border border-rose-500/40"
                                : alert.severity === "warning"
                                ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                                : "bg-slate-800 text-slate-300 border border-slate-700"
                            }`}
                          >
                            {alert.severity}
                          </span>
                        </div>

                        <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                          {alert.description}
                        </p>

                        <div className="flex items-center justify-between text-[10px] text-slate-400 mt-2 font-mono-data">
                          <span>Threshold: {alert.threshold}</span>
                          <span>{alert.timestamp}</span>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}

        {/* TAB 2: EMAIL & PUSH SUBSCRIPTIONS */}
        {mainTab === "subscriptions" && (
          <div className="flex-1 overflow-y-auto py-3 space-y-3.5 text-xs pr-0.5">
            {/* Feedback Banner */}
            {feedback && (
              <div
                className={`p-2.5 rounded-lg border text-xs flex items-center justify-between gap-2 ${
                  feedback.type === "success"
                    ? "bg-emerald-950/30 border-emerald-700/50 text-emerald-200"
                    : "bg-rose-950/30 border-rose-700/50 text-rose-200"
                }`}
              >
                <span>{feedback.text}</span>
                <button
                  onClick={() => setFeedback(null)}
                  className="text-slate-400 hover:text-white shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Browser Push Notification Control */}
            <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-xl flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <BellRing
                  className={`w-4 h-4 ${
                    pushStatus === "granted" ? "text-emerald-400" : "text-amber-400"
                  }`}
                />
                <div>
                  <div className="font-semibold text-white">Browser Push Alerts</div>
                  <div className="text-[11px] text-slate-400">
                    {pushStatus === "granted"
                      ? "Active — instant desktop/browser alerts enabled"
                      : pushStatus === "denied"
                      ? "Blocked in browser settings — allow notifications to enable"
                      : pushStatus === "unsupported"
                      ? "Not supported in this browser environment"
                      : "Permission needed for instant desktop notifications"}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                {pushStatus !== "granted" && pushStatus !== "unsupported" && (
                  <button
                    onClick={handleEnablePush}
                    className="px-3 py-1.5 bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold rounded-lg text-[11px] transition-colors"
                  >
                    Enable Push
                  </button>
                )}
                {pushStatus === "granted" && (
                  <button
                    onClick={() =>
                      triggerBrowserPushNotification({
                        title: "GeoAir Monitor Test Alert",
                        body: `Push channel verified for ${profile?.location.name || "active sector"}.`,
                        tag: "geoair-test-push",
                      })
                    }
                    className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-[11px] transition-colors"
                  >
                    Test Push
                  </button>
                )}
              </div>
            </div>

            {/* Add Email & Location Alert Form */}
            <div className="p-3.5 bg-slate-950/60 border border-slate-800 rounded-xl space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                  <Plus className="w-3.5 h-3.5 text-sky-400" />
                  <span>Add Email & Location Alert Rule</span>
                </span>
                <span className="text-[10px] text-slate-400">Powered by Resend</span>
              </div>

              {/* Email Address Input + Quick Existing Email Chips */}
              <div className="space-y-1.5">
                <label className="text-[11px] text-slate-300 font-medium block">
                  Recipient Email Address
                </label>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Mail className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      placeholder="name@example.com"
                      className="w-full pl-8 pr-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
                    />
                  </div>
                </div>
                {savedEmails.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1 pt-0.5">
                    <span className="text-[10px] text-slate-500 mr-1">Saved emails:</span>
                    {savedEmails.map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => setEmailInput(em)}
                        className={`px-2 py-0.5 rounded-full text-[10px] border transition-colors ${
                          emailInput === em
                            ? "bg-sky-500/20 border-sky-400/60 text-sky-200"
                            : "bg-slate-900 border-slate-800 text-slate-400 hover:text-white"
                        }`}
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Target Location Picker: Current GPS / Active Sector / Any Location */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-[11px] text-slate-300 font-medium">
                    Monitored Location
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleUseCurrentGps}
                      disabled={gpsLoading}
                      className={`px-2 py-1 rounded-md border text-[10px] font-medium flex items-center gap-1 transition-colors ${
                        targetLocation.source === "current_gps"
                          ? "bg-emerald-500/20 border-emerald-500/50 text-emerald-300"
                          : "bg-slate-900 border-slate-700 text-slate-300 hover:text-white"
                      }`}
                    >
                      {gpsLoading ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <LocateFixed className="w-3 h-3" />
                      )}
                      <span>Current GPS</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleUseActiveSector}
                      className={`px-2 py-1 rounded-md border text-[10px] font-medium flex items-center gap-1 transition-colors ${
                        targetLocation.source === "selected"
                          ? "bg-sky-500/20 border-sky-500/50 text-sky-300"
                          : "bg-slate-900 border-slate-700 text-slate-300 hover:text-white"
                      }`}
                    >
                      <MapPin className="w-3 h-3" />
                      <span>Active Sector</span>
                    </button>
                  </div>
                </div>

                {/* Selected Location Readout */}
                <div className="px-3 py-2 bg-slate-900/90 border border-slate-800 rounded-lg flex items-center justify-between">
                  <div className="min-w-0">
                    <div className="font-medium text-white truncate">{targetLocation.name}</div>
                    <div className="text-[10px] font-mono-data text-slate-400">
                      {targetLocation.lat.toFixed(4)}°N, {targetLocation.lng.toFixed(4)}°E
                    </div>
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 shrink-0 ml-2">
                    {targetLocation.source === "current_gps"
                      ? "GPS Lock"
                      : targetLocation.source === "custom_search"
                      ? "Custom"
                      : "Map Target"}
                  </span>
                </div>

                {/* Search Any Location */}
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={locQuery}
                    onChange={(e) => setLocQuery(e.target.value)}
                    placeholder="Or search any city / location globally..."
                    className="w-full pl-8 pr-8 py-1.5 bg-slate-900 border border-slate-800 rounded-lg text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
                  />
                  {locSearching && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                  )}

                  {locResults.length > 0 && (
                    <div className="absolute left-0 right-0 mt-1 bg-slate-900 border border-slate-700 rounded-lg shadow-2xl z-20 max-h-40 overflow-y-auto divide-y divide-slate-800">
                      {locResults.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            const label = item.country
                              ? `${item.name}, ${item.country}`
                              : item.name;
                            setTargetLocation({
                              name: label,
                              lat: item.latitude,
                              lng: item.longitude,
                              source: "custom_search",
                            });
                            setLocQuery("");
                            setLocResults([]);
                          }}
                          className="w-full text-left px-3 py-2 hover:bg-slate-800 flex items-center justify-between text-xs"
                        >
                          <span className="text-white truncate">
                            {item.name}
                            {item.country ? `, ${item.country}` : ""}
                          </span>
                          <span className="text-[10px] font-mono-data text-slate-400 shrink-0 ml-2">
                            {item.latitude.toFixed(2)}°, {item.longitude.toFixed(2)}°
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Threshold & Channel Controls */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <div>
                  <label className="text-[11px] text-slate-400 block mb-1">
                    AQI Alert Threshold
                  </label>
                  <select
                    value={aqiThreshold}
                    onChange={(e) => setAqiThreshold(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-sky-500"
                  >
                    <option value={50}>AQI ≥ 50 (Moderate+)</option>
                    <option value={100}>AQI ≥ 100 (Sensitive+)</option>
                    <option value={150}>AQI ≥ 150 (Unhealthy+)</option>
                    <option value={200}>AQI ≥ 200 (Very Unhealthy+)</option>
                  </select>
                </div>

                <div className="flex flex-col justify-end gap-1.5 text-[11px] text-slate-300">
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={emailEnabled}
                        onChange={(e) => setEmailEnabled(e.target.checked)}
                        className="accent-sky-400"
                      />
                      <span>Email</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={pushEnabled}
                        onChange={(e) => setPushEnabled(e.target.checked)}
                        className="accent-sky-400"
                      />
                      <span>Push</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={notifyOnFires}
                        onChange={(e) => setNotifyOnFires(e.target.checked)}
                        className="accent-rose-400"
                      />
                      <span>Fires</span>
                    </label>
                  </div>
                </div>
              </div>

              {/* Save / Send Action Buttons */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => handleAddSubscription(false)}
                  disabled={savingRule}
                  className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors disabled:opacity-50"
                >
                  {savingRule ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  )}
                  <span>Save Alert Rule</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleAddSubscription(true)}
                  disabled={savingRule}
                  className="px-3 py-2 bg-sky-500 hover:bg-sky-400 text-slate-950 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-50"
                >
                  {savingRule ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  <span>Save & Send Email Now</span>
                </button>
              </div>
            </div>

            {/* Saved Subscriptions List */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-300 uppercase tracking-wider">
                  Active Email & Push Subscriptions ({subscriptions.length})
                </span>
                {subscriptions.length > 0 && (
                  <button
                    onClick={handleCheckAllSubscriptions}
                    disabled={checkingAll}
                    className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700 rounded-md text-[11px] font-medium flex items-center gap-1.5 transition-colors disabled:opacity-50"
                  >
                    {checkingAll ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <BellRing className="w-3 h-3" />
                    )}
                    <span>Evaluate All Rules Now</span>
                  </button>
                )}
              </div>

              {loadingSubs ? (
                <div className="py-6 text-center text-slate-400 flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Loading alert subscriptions...</span>
                </div>
              ) : subscriptions.length === 0 ? (
                <div className="py-6 text-center text-slate-500 bg-slate-950/40 border border-slate-800/80 rounded-xl">
                  No email or push alert rules added yet. Add an email and location above.
                </div>
              ) : (
                <div className="space-y-2">
                  {subscriptions.map((sub) => (
                    <div
                      key={sub.id}
                      className="p-3 bg-slate-950/60 border border-slate-800 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-white truncate">
                            {sub.email}
                          </span>
                          <span className="text-[10px] font-mono-data px-1.5 py-0.2 bg-slate-800 text-amber-300 rounded border border-slate-700">
                            AQI ≥ {sub.aqiThreshold}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-300 truncate flex items-center gap-1">
                          <MapPin className="w-3 h-3 text-sky-400 shrink-0" />
                          <span>{sub.locationName}</span>
                          <span className="text-slate-500 font-mono-data">
                            ({sub.latitude.toFixed(2)}°, {sub.longitude.toFixed(2)}°)
                          </span>
                        </div>
                        {sub.lastNotifiedAt && (
                          <div className="text-[10px] text-emerald-400 font-mono-data">
                            Last sent: {new Date(sub.lastNotifiedAt).toLocaleString()} (AQI{" "}
                            {sub.lastNotifiedAqi ?? "—"})
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          onClick={() => handleToggleChannel(sub, "emailEnabled")}
                          title="Toggle Email Alerts"
                          className={`px-2 py-1 rounded text-[10px] font-medium border transition-colors ${
                            sub.emailEnabled
                              ? "bg-sky-500/20 border-sky-500/40 text-sky-300"
                              : "bg-slate-900 border-slate-800 text-slate-500"
                          }`}
                        >
                          Email
                        </button>
                        <button
                          onClick={() => handleToggleChannel(sub, "pushEnabled")}
                          title="Toggle Push Alerts"
                          className={`px-2 py-1 rounded text-[10px] font-medium border transition-colors ${
                            sub.pushEnabled
                              ? "bg-emerald-500/20 border-emerald-500/40 text-emerald-300"
                              : "bg-slate-900 border-slate-800 text-slate-500"
                          }`}
                        >
                          Push
                        </button>
                        <button
                          onClick={() => handleSendSingleNow(sub)}
                          disabled={sendingSubId === sub.id}
                          title="Send Live Report via Resend Now"
                          className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 rounded text-[10px] font-medium flex items-center gap-1 transition-colors disabled:opacity-50"
                        >
                          {sendingSubId === sub.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Send className="w-3 h-3 text-sky-400" />
                          )}
                          <span>Send</span>
                        </button>
                        <button
                          onClick={() => handleDeleteSub(sub.id)}
                          title="Delete Alert Rule"
                          className="p-1.5 text-slate-500 hover:text-rose-400 hover:bg-rose-950/30 rounded transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
