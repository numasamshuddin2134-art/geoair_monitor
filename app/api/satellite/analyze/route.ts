import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  SATELLITE_BANDS,
  computeSectorBbox,
  resolveGibsDateString,
  fetchSatelliteSnapshotBuffer,
  fetchMapboxStaticImage,
} from "@/lib/providers/satellite";
import { analyzeSatelliteImagery } from "@/lib/ai/satelliteVision";
import { firebaseCache } from "@/lib/cache/firebaseCache";
import {
  SatelliteAnalysisResult,
  SatelliteBand,
  SatelliteSnapshotResponse,
} from "@/lib/types/satellite";

export const dynamic = "force-dynamic";

const RequestSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  locationName: z.string().optional(),
  polygon: z.array(z.array(z.number())).nullable().optional(),
  band: z
    .enum(["true_color", "mapbox_hq", "aerosol_aod", "thermal_lst"])
    .default("true_color"),
  daysAgo: z.number().int().min(0).max(30).default(0),
  profile: z.any().optional(),
  forceRefresh: z.boolean().optional(),
});

// In-memory image buffer cache to avoid storing large base64 strings in Firebase RTDB
const imageMemoryCache = new Map<
  string,
  {
    imageDataUrl: string;
    secondaryImageUrl?: string;
    base64: string;
    mimeType: "image/png" | "image/jpeg";
    expiry: number;
  }
>();

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const daysAgoParam = Number(searchParams.get("daysAgo") || "0");
  const daysAgo = Number.isFinite(daysAgoParam) ? Math.max(0, Math.min(30, Math.floor(daysAgoParam))) : 0;
  const dateStr = (await resolveGibsDateString(daysAgo)) || "default";

  return NextResponse.json({
    status: "ready",
    service: "GeoAir Orbital Satellite Imagery Analysis",
    dateStr,
    bands: Object.values(SATELLITE_BANDS),
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = RequestSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Invalid satellite analysis request",
          details: parsed.error.issues,
        },
        { status: 400 }
      );
    }

    const {
      lat,
      lng,
      locationName,
      polygon,
      band,
      daysAgo,
      profile,
      forceRefresh,
    } = parsed.data;

    const bbox = computeSectorBbox(lat, lng, polygon);
    const bandMeta = SATELLITE_BANDS[band as SatelliteBand];
    const dateStr = await resolveGibsDateString(daysAgo);
    const captureLabel =
      band === "mapbox_hq"
        ? "Latest High-Res Mosaic"
        : dateStr
        ? `${dateStr} UTC Pass`
        : "Latest Orbital Pass";

    const cacheKey = `sat_${band}_${daysAgo}_${bbox.minLng.toFixed(2)}_${bbox.minLat.toFixed(
      2
    )}_${bbox.maxLng.toFixed(2)}_${bbox.maxLat.toFixed(2)}`;

    const now = Date.now();
    let cachedImage = !forceRefresh ? imageMemoryCache.get(cacheKey) : undefined;
    if (cachedImage && cachedImage.expiry <= now) {
      imageMemoryCache.delete(cacheKey);
      cachedImage = undefined;
    }

    let cachedAnalysis = !forceRefresh
      ? await firebaseCache.get<SatelliteAnalysisResult>(`${cacheKey}_analysis`)
      : null;

    if (cachedImage && cachedAnalysis) {
      const response: SatelliteSnapshotResponse = {
        band: band as SatelliteBand,
        bandName: bandMeta.name,
        sensor: bandMeta.sensor,
        resolution: bandMeta.resolution,
        captureDate: captureLabel,
        bbox,
        imageDataUrl: cachedImage.imageDataUrl,
        secondaryImageUrl: cachedImage.secondaryImageUrl,
        analysis: cachedAnalysis,
        cached: true,
        updatedAt: new Date().toISOString(),
      };
      return NextResponse.json({ success: true, data: response });
    }

    // 1. Fetch primary satellite image (and optical underlay if thematic band)
    let imageDataUrl = cachedImage?.imageDataUrl || "";
    let secondaryImageUrl = cachedImage?.secondaryImageUrl;
    let base64 = cachedImage?.base64 || "";
    let mimeType: "image/png" | "image/jpeg" = cachedImage?.mimeType || "image/png";

    if (!cachedImage) {
      const mapboxToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN || "";
      const needsOpticalReference =
        band === "aerosol_aod" || band === "thermal_lst" || band === "true_color";

      const [primaryImg, referenceImg] = await Promise.all([
        fetchSatelliteSnapshotBuffer(band as SatelliteBand, bbox, dateStr),
        needsOpticalReference
          ? fetchMapboxStaticImage(bbox, mapboxToken)
          : Promise.resolve(null),
      ]);

      if (primaryImg) {
        imageDataUrl = primaryImg.dataUrl;
        base64 = primaryImg.base64;
        mimeType = primaryImg.mimeType;
      } else if (referenceImg) {
        imageDataUrl = referenceImg.dataUrl;
        base64 = referenceImg.base64;
        mimeType = referenceImg.mimeType;
      }

      if (referenceImg && primaryImg) {
        secondaryImageUrl = referenceImg.dataUrl;
      }

      if (imageDataUrl) {
        imageMemoryCache.set(cacheKey, {
          imageDataUrl,
          secondaryImageUrl,
          base64,
          mimeType,
          expiry: now + 30 * 60 * 1000,
        });
      }
    }

    // 2. Run multimodal Gemini Vision analysis (or telemetry fallback)
    const analysis =
      cachedAnalysis ||
      (await analyzeSatelliteImagery({
        imageBase64: base64 || null,
        mimeType,
        band: band as SatelliteBand,
        bbox,
        captureDate: captureLabel,
        locationName:
          locationName ||
          profile?.location?.name ||
          `Sector [${lat.toFixed(2)}°, ${lng.toFixed(2)}°]`,
        profile: profile || null,
      }));

    if (!cachedAnalysis) {
      await firebaseCache.set(`${cacheKey}_analysis`, analysis, 30);
    }

    const response: SatelliteSnapshotResponse = {
      band: band as SatelliteBand,
      bandName: bandMeta.name,
      sensor: bandMeta.sensor,
      resolution: bandMeta.resolution,
      captureDate: captureLabel,
      bbox,
      imageDataUrl,
      secondaryImageUrl,
      analysis,
      cached: false,
      updatedAt: new Date().toISOString(),
    };

    return NextResponse.json({ success: true, data: response });
  } catch (error: any) {
    console.error("[API/satellite/analyze] Error:", error);
    return NextResponse.json(
      { error: "Failed to execute satellite imagery analysis" },
      { status: 500 }
    );
  }
}
