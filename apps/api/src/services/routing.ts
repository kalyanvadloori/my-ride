import type { LatLng, Place, RouteSummary } from '@my-ride/shared';
import { config } from '../config.js';

/**
 * Free OSM-backed geo services. No API key, no billing account — the reason this
 * whole project runs on the free tier. Both endpoints are public demo servers, so
 * we cache aggressively and keep request volume low.
 */

export class GeoServiceError extends Error {
  readonly code = 'GEO_SERVICE_ERROR';
}

const ROUTE_CACHE_TTL_MS = 5 * 60 * 1000;
const routeCache = new Map<string, { at: number; value: RouteSummary }>();

/** Straight-line fallback when OSRM is unreachable, so a demo never hard-fails. */
function fallbackRoute(from: LatLng, to: LatLng): RouteSummary {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(to.lat - from.lat);
  const dLng = toRad(to.lng - from.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.sin(dLng / 2) ** 2 * Math.cos(toRad(from.lat)) * Math.cos(toRad(to.lat));
  const straight = 2 * R * Math.asin(Math.sqrt(h));
  // Road distance runs ~30% longer than the crow flies in Indian cities.
  const distanceM = Math.round(straight * 1.3);
  return { distanceM, durationS: Math.round((distanceM / 1000) * 150), polyline: '' };
}

export async function getRoute(from: LatLng, to: LatLng): Promise<RouteSummary> {
  const key = [from.lat, from.lng, to.lat, to.lng].map((n) => n.toFixed(5)).join(',');
  const cached = routeCache.get(key);
  if (cached && Date.now() - cached.at < ROUTE_CACHE_TTL_MS) return cached.value;

  const url =
    `${config.osrmUrl}/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}` +
    `?overview=full&geometries=polyline6&alternatives=false&steps=false`;

  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8_000) });
    if (!res.ok) throw new GeoServiceError(`OSRM responded ${res.status}`);

    const body = (await res.json()) as {
      code: string;
      routes?: Array<{ distance: number; duration: number; geometry: string }>;
    };
    const route = body.routes?.[0];
    if (body.code !== 'Ok' || !route) throw new GeoServiceError(`OSRM: ${body.code}`);

    const summary: RouteSummary = {
      distanceM: Math.round(route.distance),
      durationS: Math.round(route.duration),
      polyline: route.geometry,
    };
    routeCache.set(key, { at: Date.now(), value: summary });
    return summary;
  } catch {
    // Public demo server rate-limited us or is down — degrade, don't break.
    return fallbackRoute(from, to);
  }
}

/** ETA from a driver's live position to a target. Used for the tracking screen. */
export async function getEta(from: LatLng, to: LatLng): Promise<{ etaSeconds: number; distanceM: number }> {
  const route = await getRoute(from, to);
  return { etaSeconds: route.durationS, distanceM: route.distanceM };
}

/* ------------------------------------------------------------------ *
 * Geocoding — Nominatim. Its usage policy asks for a real User-Agent and
 * at most 1 request/second, so searches are debounced on the client too.
 * ------------------------------------------------------------------ */

const NOMINATIM_HEADERS = { 'User-Agent': 'my-ride/0.1 (dev)', 'Accept-Language': 'en' };

export async function searchPlaces(query: string, near?: LatLng): Promise<Place[]> {
  if (query.trim().length < 3) return [];

  const params = new URLSearchParams({
    q: query,
    format: 'jsonv2',
    limit: '6',
    addressdetails: '1',
  });
  if (near) {
    // Bias results toward the user rather than returning a same-named town 900km away.
    const d = 0.5;
    params.set('viewbox', [near.lng - d, near.lat + d, near.lng + d, near.lat - d].join(','));
    params.set('bounded', '0');
  }

  const res = await fetch(`${config.nominatimUrl}/search?${params}`, {
    headers: NOMINATIM_HEADERS,
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) throw new GeoServiceError(`Nominatim responded ${res.status}`);

  const results = (await res.json()) as Array<{
    lat: string;
    lon: string;
    name?: string;
    display_name: string;
  }>;

  return results.map((r) => ({
    lat: Number(r.lat),
    lng: Number(r.lon),
    label: r.name?.trim() || r.display_name.split(',')[0]?.trim() || r.display_name,
    address: r.display_name,
  }));
}

export async function reverseGeocode(at: LatLng): Promise<Place> {
  const params = new URLSearchParams({
    lat: String(at.lat),
    lon: String(at.lng),
    format: 'jsonv2',
    zoom: '18',
  });

  try {
    const res = await fetch(`${config.nominatimUrl}/reverse?${params}`, {
      headers: NOMINATIM_HEADERS,
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) throw new GeoServiceError(`Nominatim responded ${res.status}`);

    const r = (await res.json()) as { name?: string; display_name?: string };
    const display = r.display_name ?? 'Dropped pin';
    return {
      ...at,
      label: r.name?.trim() || display.split(',')[0]?.trim() || 'Dropped pin',
      address: display,
    };
  } catch {
    return { ...at, label: 'Dropped pin' };
  }
}
