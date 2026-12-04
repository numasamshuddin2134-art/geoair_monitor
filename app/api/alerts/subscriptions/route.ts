import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { alertSubscriptionsService } from "@/lib/database/alertSubscriptions";

export const dynamic = "force-dynamic";

const CreateSubscriptionSchema = z.object({
  email: z.string().email("Valid email address is required"),
  locationName: z.string().min(1, "Location name is required"),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  locationSource: z.enum(["selected", "current_gps", "custom_search"]).default("selected"),
  aqiThreshold: z.number().min(25).max(300).default(100),
  emailEnabled: z.boolean().default(true),
  pushEnabled: z.boolean().default(true),
  notifyOnFires: z.boolean().default(true),
});

const UpdateSubscriptionSchema = z.object({
  id: z.string().min(1),
  email: z.string().email().optional(),
  locationName: z.string().min(1).optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  locationSource: z.enum(["selected", "current_gps", "custom_search"]).optional(),
  aqiThreshold: z.number().min(25).max(300).optional(),
  emailEnabled: z.boolean().optional(),
  pushEnabled: z.boolean().optional(),
  notifyOnFires: z.boolean().optional(),
});

export async function GET() {
  try {
    const subscriptions = await alertSubscriptionsService.getSubscriptions();
    return NextResponse.json({ success: true, data: subscriptions });
  } catch (err) {
    console.error("[API/alerts/subscriptions] GET error:", err);
    return NextResponse.json(
      { error: "Failed to load alert subscriptions" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = CreateSubscriptionSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid alert subscription payload", details: parsed.error.issues },
        { status: 400 }
      );
    }

    const created = await alertSubscriptionsService.addSubscription(parsed.data);
    return NextResponse.json({ success: true, data: created });
  } catch (err) {
    console.error("[API/alerts/subscriptions] POST error:", err);
    return NextResponse.json(
      { error: "Failed to create alert subscription" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = UpdateSubscriptionSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid update payload", details: parsed.error.issues },
        { status: 400 }
      );
    }

    const { id, ...patch } = parsed.data;
    const updated = await alertSubscriptionsService.updateSubscription(id, patch);

    if (!updated) {
      return NextResponse.json({ error: "Subscription not found" }, { status: 404 });
    }

    return NextResponse.json({ success: true, data: updated });
  } catch (err) {
    console.error("[API/alerts/subscriptions] PATCH error:", err);
    return NextResponse.json(
      { error: "Failed to update alert subscription" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "Subscription id is required" }, { status: 400 });
    }

    await alertSubscriptionsService.deleteSubscription(id);
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[API/alerts/subscriptions] DELETE error:", err);
    return NextResponse.json(
      { error: "Failed to delete alert subscription" },
      { status: 500 }
    );
  }
}
