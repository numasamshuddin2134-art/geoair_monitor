import {
  SatelliteBand,
  SatelliteBandMeta,
  SatelliteBbox,
} from "../types/satellite";
import { getBoundingBox } from "../geo";

export const SATELLITE_BANDS: Record<SatelliteBand, SatelliteBandMeta> = {
  true_color: {
    id: "true_color",
    name: "VIIRS True Color Optical",
    shortName: "True Color",
    sensor: "Suomi NPP / VIIRS",
    resolution: "250m Daily",
    description:
      "Near-real-time natural color orbital reflectance showing clouds, smoke plumes, dust, and surface features.",
    gibsLayer: "VIIRS_SNPP_CorrectedReflectance_TrueColor",
    tileMatrixSet: "GoogleMapsCompatible_Level9",
    maxZoom: 9,
    ext: "jpg",
  },
  mapbox_hq: {
    id: "mapbox_hq",
    name: "High-Res Terrain Optical",
    shortName: "Optical HQ",
    sensor: "Maxar / WorldView Composite",
    resolution: "0.5m–15m",
    description:
      "High-resolution cloudless orbital basemap for urban footprint, industrial zone, and land-use classification.",
    maxZoom: 18,
    ext: "png",
  },
  aerosol_aod: {
    id: "aerosol_aod",
    name: "Aerosol Optical Depth (AOD)",
    shortName: "Aerosol AOD",
    sensor: "MODIS Terra+Aqua Combined",
    resolution: "10km Daily",
    description:
      "Measures columnar atmospheric aerosol loading from wildfire smoke, urban smog, and mineral dust.",
    gibsLayer: "MODIS_Combined_Value_Added_AOD",
    tileMatrixSet: "GoogleMapsCompatible_Level6",
    maxZoom: 6,
    ext: "png",
    legend: [
      { color: "#3b82f6", label: "0.0 Clear" },
      { color: "#10b981", label: "0.3 Light" },
      { color: "#f59e0b", label: "0.6 Haze" },
      { color: "#ef4444", label: "1.0+ Dense" },
    ],
  },
  thermal_lst: {
    id: "thermal_lst",
    name: "Land Surface Temperature (Day)",
    shortName: "Surface Temp",
    sensor: "MODIS Terra Thermal IR",
    resolution: "1km Daily",
    description:
      "Daytime radiometric skin temperature highlighting urban heat islands, arid basins, and thermal stress.",
    gibsLayer: "MODIS_Terra_Land_Surface_Temp_Day",
    tileMatrixSet: "GoogleMapsCompatible_Level7",
    maxZoom: 7,
    ext: "png",
    legend: [
      { color: "#2563eb", label: "< 10°C" },
      { color: "#22c55e", label: "20°C" },
      { color: "#f59e0b", label: "35°C" },
      { color: "#dc2626", label: "45°C+" },
    ],
  },
};

/**
 * Compute a well-proportioned bounding box for satellite snapshot capture
 * matching a 16:10 (640x400) aspect ratio.
 */
export function computeSectorBbox(
  lat: number,
  lng: number,
  polygon?: number[][] | null
): SatelliteBbox {
  if (polygon && polygon.length >= 3) {
    const raw = getBoundingBox(polygon);
    const padLat = Math.max(0.08, (raw.maxLat - raw.minLat) * 0.22);
    const padLng = Math.max(0.12, (raw.maxLng - raw.minLng) * 0.22);
    return clampBbox({
      minLng: raw.minLng - padLng,
      minLat: raw.minLat - padLat,
      maxLng: raw.maxLng + padLng,
      maxLat: raw.maxLat + padLat,
    });
  }

  // Default sector window ~90km x 56km around point
  const latDelta = 0.42;
  const cosLat = Math.max(0.25, Math.cos((lat * Math.PI) / 180));
  const lngDelta = Math.min(2.5, (latDelta * 1.6) / cosLat);

  return clampBbox({
    minLng: lng - lngDelta,
    minLat: lat - latDelta,
    maxLng: lng + lngDelta,
    maxLat: lat + latDelta,
  });
}

function clampBbox(bbox: SatelliteBbox): SatelliteBbox {
  return {
    minLng: Number(Math.max(-179.9, Math.min(179.9, bbox.minLng)).toFixed(4)),
    minLat: Number(Math.max(-84.5, Math.min(84.5, bbox.minLat)).toFixed(4)),
    maxLng: Number(Math.max(-179.9, Math.min(179.9, bbox.maxLng)).toFixed(4)),
    maxLat: Number(Math.max(-84.5, Math.min(84.5, bbox.maxLat)).toFixed(4)),
  };
}

/**
 * Build Mapbox GL compatible WMTS / raster tile template URL for a given band.
 */
export function getSatelliteTileUrl(
  band: SatelliteBand,
  mapboxToken: string,
  dateOrDefault: string = "default"
): string {
  if (band === "mapbox_hq") {
    return `https://api.mapbox.com/v4/mapbox.satellite/{z}/{x}/{y}@2x.png?access_token=${mapboxToken}`;
  }

  const meta = SATELLITE_BANDS[band];
  const layer = meta.gibsLayer || "VIIRS_SNPP_CorrectedReflectance_TrueColor";
  const matrix = meta.tileMatrixSet || "GoogleMapsCompatible_Level9";
  return `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/${layer}/default/${dateOrDefault}/${matrix}/{z}/{y}/{x}.${meta.ext}`;
}

let cachedServerBaseDate: { dateMs: number; fetchedAt: number } | null = null;

/**
 * Resolve real-world UTC date using NASA GIBS HTTP Date header so imagery
 * queries stay valid regardless of local machine clock drift.
 */
export async function resolveGibsDateString(daysAgo: number = 0): Promise<string | null> {
  if (daysAgo <= 0) {
    // 'default' on GIBS resolves to the latest global mosaic automatically
    return null;
  }

  const now = Date.now();
  let baseMs = now;

  if (cachedServerBaseDate && now - cachedServerBaseDate.fetchedAt < 3600_000) {
    baseMs = cachedServerBaseDate.dateMs;
  } else {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2500);
      const res = await fetch("https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/1.0.0/WMTSCapabilities.xml", {
        method: "HEAD",
        signal: controller.signal,
      });
      clearTimeout(timer);
      const headerDate = res.headers.get("date");
      if (headerDate) {
        const parsed = Date.parse(headerDate);
        if (!Number.isNaN(parsed)) {
          baseMs = parsed;
          cachedServerBaseDate = { dateMs: parsed, fetchedAt: now };
        }
      }
    } catch {
      // Fallback to local clock minus 1 day buffer if unreachable
    }
  }

  const target = new Date(baseMs - daysAgo * 86_400_000);
  return target.toISOString().slice(0, 10);
}

/**
 * Fetch a satellite snapshot image (640x400) as base64 data URL.
 */
export async function fetchSatelliteSnapshotBuffer(
  band: SatelliteBand,
  bbox: SatelliteBbox,
  dateStr: string | null
): Promise<{ base64: string; mimeType: "image/png" | "image/jpeg"; dataUrl: string } | null> {
  const mapboxToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN || "";

  if (band === "mapbox_hq") {
    return fetchMapboxStaticImage(bbox, mapboxToken);
  }

  const meta = SATELLITE_BANDS[band];
  if (meta.gibsLayer) {
    const transparent = band === "aerosol_aod" || band === "thermal_lst" ? "&TRANSPARENT=true" : "";
    const timeParam = dateStr ? `&TIME=${dateStr}` : "";
    const wmsUrl =
      `https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi` +
      `?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap` +
      `&LAYERS=${meta.gibsLayer}&STYLES=&SRS=EPSG:4326` +
      `&BBOX=${bbox.minLng},${bbox.minLat},${bbox.maxLng},${bbox.maxLat}` +
      `&WIDTH=640&HEIGHT=400&FORMAT=image/png${transparent}${timeParam}`;

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 9000);
      const res = await fetch(wmsUrl, {
        headers: { "User-Agent": "GeoAir-Monitor/1.0" },
        signal: controller.signal,
      });
      clearTimeout(timer);

      const contentType = res.headers.get("content-type") || "";
      if (res.ok && contentType.startsWith("image/")) {
        const arrayBuf = await res.arrayBuffer();
        if (arrayBuf.byteLength > 800) {
          const base64 = Buffer.from(arrayBuf).toString("base64");
          const mimeType = contentType.includes("jpeg") ? "image/jpeg" : "image/png";
          return {
            base64,
            mimeType,
            dataUrl: `data:${mimeType};base64,${base64}`,
          };
        }
      }
    } catch (err) {
      console.warn(`[SatelliteProvider] GIBS WMS fetch failed for ${band}:`, err);
    }
  }

  // Fallback to Mapbox Static Satellite if GIBS times out or has swath gap
  return fetchMapboxStaticImage(bbox, mapboxToken);
}

export async function fetchMapboxStaticImage(
  bbox: SatelliteBbox,
  mapboxToken: string
): Promise<{ base64: string; mimeType: "image/png" | "image/jpeg"; dataUrl: string } | null> {
  if (!mapboxToken || mapboxToken === "KEy" || mapboxToken === "your_mapbox_token_here") {
    return null;
  }

  const url = `https://api.mapbox.com/styles/v1/mapbox/satellite-v9/static/[${bbox.minLng},${bbox.minLat},${bbox.maxLng},${bbox.maxLat}]/640x400@2x?access_token=${mapboxToken}&attribution=false&logo=false`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);

    const contentType = res.headers.get("content-type") || "";
    if (res.ok && contentType.startsWith("image/")) {
      const arrayBuf = await res.arrayBuffer();
      const base64 = Buffer.from(arrayBuf).toString("base64");
      const mimeType = contentType.includes("png") ? "image/png" : "image/jpeg";
      return {
        base64,
        mimeType,
        dataUrl: `data:${mimeType};base64,${base64}`,
      };
    }
  } catch (err) {
    console.warn("[SatelliteProvider] Mapbox static satellite fetch failed:", err);
  }

  return null;
}
