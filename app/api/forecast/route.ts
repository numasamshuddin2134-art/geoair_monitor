import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { pollutionForecastProvider } from "@/lib/providers/forecast";

export const dynamic = "force-dynamic";

const ForecastQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  horizon: z.enum(["24h", "72h", "120h"]).default("72h"),
  name: z.string().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const parsed = ForecastQuerySchema.safeParse({
      lat: searchParams.get("lat"),
      lng: searchParams.get("lng"),
      horizon: searchParams.get("horizon") || "72h",
      name: searchParams.get("name") || undefined,
    });

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Invalid forecast query parameters",
          details: parsed.error.issues,
        },
        { status: 400 }
      );
    }

    const data = await pollutionForecastProvider.getForecast(
      parsed.data.lat,
      parsed.data.lng,
      parsed.data.horizon,
      parsed.data.name
    );

    return NextResponse.json({ success: true, data });
  } catch (error: any) {
    console.error("[API/forecast] Error:", error);
    return NextResponse.json(
      { error: "Failed to generate pollution forecast" },
      { status: 500 }
    );
  }
}
