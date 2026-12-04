import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { environmentalProvider } from "@/lib/providers/environmental";
import { alertSubscriptionsService } from "@/lib/database/alertSubscriptions";
import { sendResendAlertEmail } from "@/lib/notifications/resendMailer";
import { AlertDispatchResult } from "@/lib/types/alerts";

export const dynamic = "force-dynamic";

const SendAlertSchema = z.object({
  subscriptionId: z.string().optional(),
  email: z.string().email().optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  locationName: z.string().optional(),
  aqiThreshold: z.number().min(25).max(300).optional(),
  notifyOnFires: z.boolean().optional(),
  forceSend: z.boolean().default(false),
  checkAll: z.boolean().default(false),
});

function evaluateTriggers(params: {
  aqi: number;
  pm25: number;
  fireCount: number;
  aqiThreshold: number;
  notifyOnFires: boolean;
}): string[] {
  const reasons: string[] = [];
  if (params.aqi >= params.aqiThreshold) {
    reasons.push(`US AQI (${params.aqi}) reached/exceeded threshold (${params.aqiThreshold}).`);
  }
  if (params.pm25 > 35) {
    reasons.push(`Elevated PM2.5 fine particulates at ${params.pm25} µg/m³.`);
  }
  if (params.notifyOnFires && params.fireCount > 0) {
    reasons.push(`${params.fireCount} active NASA FIRMS thermal hotspot(s) detected nearby.`);
  }
  return reasons;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = SendAlertSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid alert dispatch request", details: parsed.error.issues },
        { status: 400 }
      );
    }

    const {
      subscriptionId,
      email,
      lat,
      lng,
      locationName,
      aqiThreshold = 100,
      notifyOnFires = true,
      forceSend,
      checkAll,
    } = parsed.data;

    // Mode 1: Evaluate all saved subscriptions
    if (checkAll) {
      const subscriptions = await alertSubscriptionsService.getSubscriptions();
      const results: AlertDispatchResult[] = [];

      for (const sub of subscriptions) {
        const profile = await environmentalProvider.getPointProfile(
          sub.latitude,
          sub.longitude,
          sub.locationName
        );
        const aqi = profile.airQuality.usAqi;
        const pm25 = profile.airQuality.pollutants.pm2_5?.value ?? 0;
        const fireCount = profile.fires.count;

        const reasons = evaluateTriggers({
          aqi,
          pm25,
          fireCount,
          aqiThreshold: sub.aqiThreshold,
          notifyOnFires: sub.notifyOnFires,
        });

        const triggered = reasons.length > 0;
        if (triggered && sub.emailEnabled) {
          const mailRes = await sendResendAlertEmail({
            to: sub.email,
            profile,
            aqiThreshold: sub.aqiThreshold,
            triggeredReasons: reasons,
            isTestOrManual: false,
          });

          if (mailRes.ok) {
            await alertSubscriptionsService.updateSubscription(sub.id, {
              lastNotifiedAt: new Date().toISOString(),
              lastNotifiedAqi: aqi,
            });
          }

          results.push({
            subscriptionId: sub.id,
            email: sub.email,
            locationName: sub.locationName,
            sent: mailRes.ok,
            triggered: true,
            messageId: mailRes.messageId,
            evaluatedAqi: aqi,
            fireCount,
            reason: reasons[0],
            error: mailRes.error,
          });
        } else {
          results.push({
            subscriptionId: sub.id,
            email: sub.email,
            locationName: sub.locationName,
            sent: false,
            triggered,
            evaluatedAqi: aqi,
            fireCount,
            reason: triggered
              ? "Threshold exceeded (Email disabled; Push-only rule)"
              : `Nominal (AQI ${aqi} < threshold ${sub.aqiThreshold})`,
          });
        }
      }

      return NextResponse.json({ success: true, results });
    }

    // Mode 2: Dispatch for a specific saved subscription
    if (subscriptionId) {
      const subscriptions = await alertSubscriptionsService.getSubscriptions();
      const sub = subscriptions.find((s) => s.id === subscriptionId);
      if (!sub) {
        return NextResponse.json({ error: "Subscription not found" }, { status: 404 });
      }

      const profile = await environmentalProvider.getPointProfile(
        sub.latitude,
        sub.longitude,
        sub.locationName
      );
      const aqi = profile.airQuality.usAqi;
      const pm25 = profile.airQuality.pollutants.pm2_5?.value ?? 0;
      const fireCount = profile.fires.count;
      const reasons = evaluateTriggers({
        aqi,
        pm25,
        fireCount,
        aqiThreshold: sub.aqiThreshold,
        notifyOnFires: sub.notifyOnFires,
      });

      const triggered = reasons.length > 0;
      if (!triggered && !forceSend) {
        return NextResponse.json({
          success: true,
          result: {
            subscriptionId: sub.id,
            email: sub.email,
            locationName: sub.locationName,
            sent: false,
            triggered: false,
            evaluatedAqi: aqi,
            fireCount,
            reason: `Sector is below threshold (AQI ${aqi} < ${sub.aqiThreshold})`,
          } satisfies AlertDispatchResult,
        });
      }

      const mailRes = await sendResendAlertEmail({
        to: sub.email,
        profile,
        aqiThreshold: sub.aqiThreshold,
        triggeredReasons: reasons,
        isTestOrManual: forceSend && !triggered,
      });

      if (mailRes.ok) {
        await alertSubscriptionsService.updateSubscription(sub.id, {
          lastNotifiedAt: new Date().toISOString(),
          lastNotifiedAqi: aqi,
        });
      }

      return NextResponse.json({
        success: mailRes.ok,
        result: {
          subscriptionId: sub.id,
          email: sub.email,
          locationName: sub.locationName,
          sent: mailRes.ok,
          triggered,
          messageId: mailRes.messageId,
          evaluatedAqi: aqi,
          fireCount,
          reason: reasons[0] || "Instant sector report sent",
          error: mailRes.error,
        } satisfies AlertDispatchResult,
        error: mailRes.error,
      });
    }

    // Mode 3: Ad-hoc email dispatch for any coordinates or current location
    if (!email || lat === undefined || lng === undefined) {
      return NextResponse.json(
        { error: "Provide subscriptionId, checkAll: true, or email + lat + lng." },
        { status: 400 }
      );
    }

    const profile = await environmentalProvider.getPointProfile(
      lat,
      lng,
      locationName || `Sector [${lat.toFixed(2)}°, ${lng.toFixed(2)}°]`
    );
    const aqi = profile.airQuality.usAqi;
    const pm25 = profile.airQuality.pollutants.pm2_5?.value ?? 0;
    const fireCount = profile.fires.count;
    const reasons = evaluateTriggers({
      aqi,
      pm25,
      fireCount,
      aqiThreshold,
      notifyOnFires,
    });

    const mailRes = await sendResendAlertEmail({
      to: email,
      profile,
      aqiThreshold,
      triggeredReasons: reasons,
      isTestOrManual: forceSend || reasons.length === 0,
    });

    return NextResponse.json({
      success: mailRes.ok,
      result: {
        email,
        locationName: profile.location.name,
        sent: mailRes.ok,
        triggered: reasons.length > 0,
        messageId: mailRes.messageId,
        evaluatedAqi: aqi,
        fireCount,
        reason: reasons[0] || "Instant sector report sent",
        error: mailRes.error,
      } satisfies AlertDispatchResult,
      error: mailRes.error,
    });
  } catch (err: any) {
    console.error("[API/alerts/send] Error:", err);
    return NextResponse.json(
      { error: "Failed to evaluate and send alert" },
      { status: 500 }
    );
  }
}
