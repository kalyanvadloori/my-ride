import { useEffect, useRef, useState } from 'react';
import type { LatLng } from '@my-ride/shared';

/** Hyderabad city centre — where the map opens before we know anything better. */
export const DEFAULT_CENTER: LatLng = { lat: 17.4483, lng: 78.3915 };

export interface GeoState {
  at: LatLng | null;
  heading: number;
  accuracy: number | null;
  error: string | null;
  /** True until the first fix (or failure) lands. */
  loading: boolean;
}

function describe(err: GeolocationPositionError): string {
  switch (err.code) {
    case err.PERMISSION_DENIED:
      return 'Location permission denied. Enable it to book a ride.';
    case err.POSITION_UNAVAILABLE:
      return 'Location unavailable right now.';
    case err.TIMEOUT:
      return 'Took too long to get your location.';
    default:
      return 'Could not read your location.';
  }
}

/**
 * Continuous position watch. `enabled` lets a driver's tracking start only once
 * they go online, rather than burning battery on the login screen.
 */
export function useGeolocation(enabled = true): GeoState {
  const [state, setState] = useState<GeoState>({
    at: null,
    heading: 0,
    accuracy: null,
    error: null,
    loading: true,
  });
  const lastHeading = useRef(0);
  const lastAt = useRef<LatLng | null>(null);

  useEffect(() => {
    if (!enabled) return;
    if (!('geolocation' in navigator)) {
      setState((s) => ({ ...s, loading: false, error: 'This browser has no geolocation.' }));
      return;
    }

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        // heading is null when stationary — hold the last known one so the marker
        // doesn't snap back to north every time the rider stops at a light.
        if (pos.coords.heading != null && !Number.isNaN(pos.coords.heading)) {
          lastHeading.current = pos.coords.heading;
        }
        // watchPosition fires ~1/s and would hand out a fresh object every time.
        // Reuse the previous one when we haven't really moved, so effects keyed on
        // `at` (place search debounce, map recentre) don't restart constantly.
        const next = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        const prev = lastAt.current;
        const moved =
          !prev ||
          Math.abs(prev.lat - next.lat) > 2e-5 || // ~2 metres
          Math.abs(prev.lng - next.lng) > 2e-5;
        if (moved) lastAt.current = next;

        setState({
          at: lastAt.current,
          heading: lastHeading.current,
          accuracy: pos.coords.accuracy,
          error: null,
          loading: false,
        });
      },
      (err) => setState((s) => ({ ...s, loading: false, error: describe(err) })),
      { enableHighAccuracy: true, maximumAge: 5_000, timeout: 20_000 },
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [enabled]);

  return state;
}
