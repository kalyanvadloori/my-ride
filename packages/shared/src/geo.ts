import type { LatLng } from './domain.js';

const EARTH_RADIUS_M = 6_371_000;

const toRad = (deg: number) => (deg * Math.PI) / 180;
const toDeg = (rad: number) => (rad * 180) / Math.PI;

/** Great-circle distance in metres. Good enough at city scale. */
export function haversineM(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const h =
    Math.sin(dLat / 2) ** 2 + Math.sin(dLng / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2);
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

/** Initial bearing a→b in degrees clockwise from north. Rotates the vehicle marker. */
export function bearing(a: LatLng, b: LatLng): number {
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const dLng = toRad(b.lng - a.lng);

  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

/* ------------------------------------------------------------------ *
 * Geohash — used to shrink the "drivers near me" scan before we pay for
 * haversine on every candidate.
 * ------------------------------------------------------------------ */

const BASE32 = '0123456789bcdefghjkmnpqrstuvwxyz';

export function encodeGeohash(lat: number, lng: number, precision = 7): string {
  let latRange: [number, number] = [-90, 90];
  let lngRange: [number, number] = [-180, 180];
  let hash = '';
  let bits = 0;
  let bitCount = 0;
  let even = true;

  while (hash.length < precision) {
    if (even) {
      const mid = (lngRange[0] + lngRange[1]) / 2;
      if (lng >= mid) {
        bits = (bits << 1) | 1;
        lngRange = [mid, lngRange[1]];
      } else {
        bits = bits << 1;
        lngRange = [lngRange[0], mid];
      }
    } else {
      const mid = (latRange[0] + latRange[1]) / 2;
      if (lat >= mid) {
        bits = (bits << 1) | 1;
        latRange = [mid, latRange[1]];
      } else {
        bits = bits << 1;
        latRange = [latRange[0], mid];
      }
    }
    even = !even;

    if (++bitCount === 5) {
      hash += BASE32[bits];
      bits = 0;
      bitCount = 0;
    }
  }
  return hash;
}

/**
 * Geohash prefix length that comfortably covers a given radius.
 * Precision 5 ≈ 5 km cell, 6 ≈ 1.2 km, 7 ≈ 150 m.
 */
export function precisionForRadius(radiusM: number): number {
  if (radiusM > 20_000) return 3;
  if (radiusM > 5_000) return 4;
  if (radiusM > 1_200) return 5;
  if (radiusM > 150) return 6;
  return 7;
}

/**
 * The cell containing `center` plus its 8 neighbours — a point near a cell edge
 * would otherwise miss drivers standing just across the boundary.
 */
export function coveringPrefixes(center: LatLng, radiusM: number): string[] {
  const precision = precisionForRadius(radiusM);
  // Degree offsets that step roughly one cell in each direction.
  const dLat = radiusM / 111_320;
  const dLng = radiusM / (111_320 * Math.cos(toRad(center.lat)) || 1);

  const prefixes = new Set<string>();
  for (const latStep of [-1, 0, 1]) {
    for (const lngStep of [-1, 0, 1]) {
      prefixes.add(
        encodeGeohash(center.lat + latStep * dLat, center.lng + lngStep * dLng, precision),
      );
    }
  }
  return [...prefixes];
}

/** Linear interpolation between two points — smooths marker movement between pings. */
export function lerpLatLng(a: LatLng, b: LatLng, t: number): LatLng {
  const clamped = Math.min(1, Math.max(0, t));
  return {
    lat: a.lat + (b.lat - a.lat) * clamped,
    lng: a.lng + (b.lng - a.lng) * clamped,
  };
}

/** Decode an OSRM-style encoded polyline. `precision` is 5 for polyline, 6 for polyline6. */
export function decodePolyline(encoded: string, precision = 6): LatLng[] {
  const factor = 10 ** precision;
  const points: LatLng[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let result = 0;
    let shift = 0;
    let byte: number;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lat += result & 1 ? ~(result >> 1) : result >> 1;

    result = 0;
    shift = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lng += result & 1 ? ~(result >> 1) : result >> 1;

    points.push({ lat: lat / factor, lng: lng / factor });
  }
  return points;
}
