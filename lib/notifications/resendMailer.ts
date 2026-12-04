import { EnvironmentalProfile } from "../types/environmental";

export interface SendAlertEmailParams {
  to: string;
  profile: EnvironmentalProfile;
  aqiThreshold: number;
  triggeredReasons: string[];
  isTestOrManual?: boolean;
}

export interface SendEmailResponse {
  ok: boolean;
  messageId?: string;
  error?: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function sendResendAlertEmail(
  params: SendAlertEmailParams
): Promise<SendEmailResponse> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    return {
      ok: false,
      error: "RESEND_API_KEY is not configured in server environment variables.",
    };
  }

  const fromEmail =
    process.env.RESEND_FROM_EMAIL || "GeoAir Monitor <onboarding@resend.dev>";

  const { to, profile, aqiThreshold, triggeredReasons, isTestOrManual } = params;
  const aqi = profile.airQuality.usAqi;
  const cat = profile.airQuality.category;
  const locName = profile.location.name;
  const pm25 = profile.airQuality.pollutants.pm2_5?.value ?? 0;
  const pm10 = profile.airQuality.pollutants.pm10?.value ?? 0;
  const no2 = profile.airQuality.pollutants.nitrogen_dioxide?.value ?? 0;
  const o3 = profile.airQuality.pollutants.ozone?.value ?? 0;

  const badgePrefix = isTestOrManual ? "[SECTOR REPORT]" : "[AIR QUALITY ALERT]";
  const subject = `${badgePrefix} ${locName}: AQI ${aqi} (${cat.label})`;

  const reasonsHtml =
    triggeredReasons.length > 0
      ? triggeredReasons
          .map((r) => `<li style="margin-bottom:4px;">${escapeHtml(r)}</li>`)
          .join("")
      : `<li>Manual sector telemetry briefing requested (threshold: AQI ${aqiThreshold}).</li>`;

  const html = `
  <div style="background:#090d16;color:#f8fafc;font-family:Inter,Segoe UI,Arial,sans-serif;padding:24px;border-radius:12px;max-width:600px;margin:0 auto;border:1px solid #1e293b;">
    <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #1e293b;padding-bottom:14px;margin-bottom:18px;">
      <div>
        <div style="font-size:11px;letter-spacing:1.2px;text-transform:uppercase;color:#38bdf8;font-weight:700;">GeoAir Monitor // Alert Dispatch</div>
        <h2 style="margin:4px 0 0;font-size:20px;color:#ffffff;">${escapeHtml(locName)}</h2>
        <div style="font-size:12px;color:#94a3b8;margin-top:2px;">
          ${profile.location.latitude.toFixed(4)}°N, ${profile.location.longitude.toFixed(4)}°E
        </div>
      </div>
    </div>

    <div style="background:#0f172a;border:1px solid #334155;border-radius:10px;padding:16px;margin-bottom:16px;">
      <div style="font-size:11px;color:#94a3b8;text-transform:uppercase;letter-spacing:0.8px;">US EPA Air Quality Index</div>
      <div style="font-size:34px;font-weight:800;color:${escapeHtml(cat.color)};margin:4px 0;">
        ${aqi} <span style="font-size:14px;font-weight:600;color:#e2e8f0;">• ${escapeHtml(cat.label)}</span>
      </div>
      <div style="font-size:13px;color:#cbd5e1;line-height:1.5;">
        Dominant Pollutant: <strong>${escapeHtml(profile.airQuality.dominantPollutant)}</strong> | Configured Threshold: <strong>AQI ${aqiThreshold}</strong>
      </div>
    </div>

    <div style="background:#0f172a;border:1px solid #1e293b;border-radius:10px;padding:14px;margin-bottom:16px;">
      <div style="font-size:11px;color:#f59e0b;text-transform:uppercase;font-weight:700;margin-bottom:6px;">Alert Triggers</div>
      <ul style="margin:0;padding-left:18px;font-size:13px;color:#e2e8f0;line-height:1.5;">
        ${reasonsHtml}
      </ul>
    </div>

    <table style="width:100%;border-collapse:collapse;margin-bottom:16px;font-size:13px;">
      <tr>
        <td style="padding:10px;background:#0f172a;border:1px solid #1e293b;border-radius:8px;">
          <div style="font-size:11px;color:#94a3b8;">PM2.5 / PM10</div>
          <div style="font-weight:700;color:#ffffff;margin-top:2px;">${pm25} / ${pm10} µg/m³</div>
        </td>
        <td style="width:10px;"></td>
        <td style="padding:10px;background:#0f172a;border:1px solid #1e293b;border-radius:8px;">
          <div style="font-size:11px;color:#94a3b8;">O₃ / NO₂</div>
          <div style="font-weight:700;color:#ffffff;margin-top:2px;">${o3} / ${no2} µg/m³</div>
        </td>
      </tr>
      <tr><td colspan="3" style="height:8px;"></td></tr>
      <tr>
        <td style="padding:10px;background:#0f172a;border:1px solid #1e293b;border-radius:8px;">
          <div style="font-size:11px;color:#94a3b8;">Weather & Wind</div>
          <div style="font-weight:700;color:#ffffff;margin-top:2px;">${profile.weather.temperature}°C • ${profile.weather.windSpeed} km/h ${escapeHtml(profile.weather.windCompass)}</div>
        </td>
        <td style="width:10px;"></td>
        <td style="padding:10px;background:#0f172a;border:1px solid #1e293b;border-radius:8px;">
          <div style="font-size:11px;color:#94a3b8;">NASA FIRMS Fires</div>
          <div style="font-weight:700;color:${profile.fires.count > 0 ? "#ef4444" : "#10b981"};margin-top:2px;">${profile.fires.count} Hotspot(s)</div>
        </td>
      </tr>
    </table>

    <div style="background:#0f172a;border-left:3px solid #38bdf8;padding:12px 14px;border-radius:6px;margin-bottom:16px;">
      <div style="font-size:11px;color:#38bdf8;font-weight:700;text-transform:uppercase;margin-bottom:4px;">Recommended Health Guidance</div>
      <div style="font-size:13px;color:#e2e8f0;line-height:1.5;">${escapeHtml(cat.healthRecommendation)}</div>
    </div>

    <div style="font-size:11px;color:#64748b;border-top:1px solid #1e293b;padding-top:12px;">
      Generated at ${escapeHtml(new Date(profile.updatedAt).toUTCString())} • GeoAir Monitor Environmental Intelligence
    </div>
  </div>
  `;

  const text = [
    `${badgePrefix} ${locName} (${profile.location.latitude.toFixed(4)}, ${profile.location.longitude.toFixed(4)})`,
    `US AQI: ${aqi} (${cat.label}) | Dominant Pollutant: ${profile.airQuality.dominantPollutant}`,
    `PM2.5: ${pm25} µg/m³ | PM10: ${pm10} µg/m³ | O3: ${o3} µg/m³ | NO2: ${no2} µg/m³`,
    `Weather: ${profile.weather.temperature}°C, Wind ${profile.weather.windSpeed} km/h ${profile.weather.windCompass}`,
    `NASA FIRMS Hotspots: ${profile.fires.count}`,
    `Triggers: ${triggeredReasons.join("; ") || "Manual briefing dispatch"}`,
    `Guidance: ${cat.healthRecommendation}`,
  ].join("\n");

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [to],
        subject,
        html,
        text,
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      return {
        ok: false,
        error: data?.message || data?.error?.message || `Resend HTTP ${res.status}`,
      };
    }

    return {
      ok: true,
      messageId: data?.id,
    };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || "Network error sending email via Resend",
    };
  }
}
