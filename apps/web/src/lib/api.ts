import type {
  FareBreakdown,
  LatLng,
  Place,
  RideView,
  RouteSummary,
  VehicleType,
} from '@my-ride/shared';

/**
 * Follow the page's own host by default, so opening the app on 127.0.0.1 or a LAN IP
 * (phone testing) talks to the API on that same host instead of a hardcoded localhost
 * that only resolves on the dev machine. VITE_API_URL overrides for real deployments.
 */
export const API_URL =
  import.meta.env.VITE_API_URL ??
  (typeof window !== 'undefined'
    ? `${window.location.protocol}//${window.location.hostname}:4000`
    : 'http://localhost:4000');

export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/** Identity headers mirror the socket handshake — one dev auth story, two transports. */
let identity: { id: string; role: 'rider' | 'driver' } | null = null;

export function setApiIdentity(next: typeof identity) {
  identity = next;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(identity ? { 'x-user-id': identity.id, 'x-user-role': identity.role } : {}),
        ...init.headers,
      },
    });
  } catch {
    // fetch only rejects on network/CORS failure, and "Failed to fetch" tells the
    // user nothing actionable. Name the actual suspect.
    throw new ApiError('NETWORK', `Cannot reach the server at ${API_URL}. Is the API running?`);
  }

  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { code?: string; message?: string };
    throw new ApiError(body.code ?? 'HTTP_ERROR', body.message ?? `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export interface RideOption {
  vehicleType: VehicleType;
  fare: FareBreakdown;
  etaSeconds: number;
}

export const api = {
  searchPlaces: (q: string, near?: LatLng) => {
    const params = new URLSearchParams({ q });
    if (near) {
      params.set('lat', String(near.lat));
      params.set('lng', String(near.lng));
    }
    return request<{ results: Place[] }>(`/places/search?${params}`).then((r) => r.results);
  },

  reverseGeocode: (at: LatLng) =>
    request<{ place: Place }>(`/places/reverse?lat=${at.lat}&lng=${at.lng}`).then((r) => r.place),

  /** One route lookup, all three vehicle prices — keeps us inside OSRM's rate limits. */
  quote: (pickup: Place, drop: Place) =>
    request<{ route: RouteSummary; options: RideOption[] }>('/rides/quote', {
      method: 'POST',
      body: JSON.stringify({ pickup, drop }),
    }),

  createRide: (pickup: Place, drop: Place, vehicleType: VehicleType) =>
    request<{ ride: RideView }>('/rides', {
      method: 'POST',
      body: JSON.stringify({ pickup, drop, vehicleType }),
    }).then((r) => r.ride),

  getRide: (rideId: string) =>
    request<{ ride: RideView }>(`/rides/${rideId}`).then((r) => r.ride),

  cancellationQuote: (rideId: string) =>
    request<{ quote: { allowed: boolean; fee: number; message: string } }>(
      `/rides/${rideId}/cancellation-quote`,
    ).then((r) => r.quote),

  myRides: () => request<{ rides: RideView[] }>('/me/rides').then((r) => r.rides),

  saveProfile: (profile: Record<string, unknown>) =>
    request<{ profile: unknown }>('/me/profile', {
      method: 'PUT',
      body: JSON.stringify(profile),
    }),
};
