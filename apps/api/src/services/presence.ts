import { encodeGeohash, type DriverPresence, type LatLng, type VehicleType } from '@my-ride/shared';
import { getStore } from '../store/index.js';

/**
 * Driver presence. Every write recomputes the geohash so the matcher's proximity
 * query stays correct without a second round trip.
 */

export async function goOnline(
  driverId: string,
  at: LatLng,
  vehicleType: VehicleType,
): Promise<DriverPresence> {
  const presence: DriverPresence = {
    driverId,
    lat: at.lat,
    lng: at.lng,
    heading: 0,
    geohash: encodeGeohash(at.lat, at.lng),
    vehicleType,
    isOnline: true,
    activeRideId: null,
    updatedAt: Date.now(),
  };
  await getStore().setPresence(presence);
  return presence;
}

export async function goOffline(driverId: string): Promise<void> {
  await getStore().clearPresence(driverId);
}

export async function updateLocation(
  driverId: string,
  at: LatLng,
  heading: number,
): Promise<DriverPresence | null> {
  const store = getStore();
  const existing = await store.getPresence(driverId);
  if (!existing) return null;

  const next: DriverPresence = {
    ...existing,
    lat: at.lat,
    lng: at.lng,
    heading,
    geohash: encodeGeohash(at.lat, at.lng),
    updatedAt: Date.now(),
  };
  await store.setPresence(next);
  return next;
}

/** Bind/unbind the driver to a ride so the matcher skips them while they're busy. */
export async function setActiveRide(driverId: string, rideId: string | null): Promise<void> {
  const store = getStore();
  const existing = await store.getPresence(driverId);
  if (!existing) return;
  await store.setPresence({ ...existing, activeRideId: rideId, updatedAt: Date.now() });
}
