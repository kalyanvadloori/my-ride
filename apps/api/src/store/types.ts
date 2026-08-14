import type { DriverPresence, DriverProfile, Ride, RiderProfile } from '@my-ride/shared';

/**
 * Storage seam. The whole app talks to this interface, so `memory` (zero setup,
 * instant local dev) and `firebase` (Firestore + RTDB) are drop-in swappable.
 */
export interface Store {
  readonly driver: 'memory' | 'firebase';

  /* --- rides --- */
  createRide(ride: Ride): Promise<Ride>;
  getRide(rideId: string): Promise<Ride | null>;
  listRidesForUser(userId: string, role: 'rider' | 'driver', limit?: number): Promise<Ride[]>;

  /**
   * Read-modify-write a ride atomically. `mutate` may throw to abort; whatever it
   * returns is persisted. This is what makes two drivers racing to accept safe —
   * the loser's transaction sees the already-ACCEPTED status and throws.
   */
  updateRide(rideId: string, mutate: (current: Ride) => Ride): Promise<Ride>;

  /* --- presence --- */
  setPresence(presence: DriverPresence): Promise<void>;
  clearPresence(driverId: string): Promise<void>;
  getPresence(driverId: string): Promise<DriverPresence | null>;
  /** Everyone whose geohash starts with one of `prefixes`. */
  findPresenceByPrefixes(prefixes: string[]): Promise<DriverPresence[]>;

  /* --- profiles --- */
  getDriver(driverId: string): Promise<DriverProfile | null>;
  getRider(riderId: string): Promise<RiderProfile | null>;
  upsertDriver(driver: DriverProfile): Promise<void>;
  upsertRider(rider: RiderProfile): Promise<void>;
}

export class NotFoundError extends Error {
  readonly code = 'NOT_FOUND';
  constructor(what: string) {
    super(`${what} not found`);
    this.name = 'NotFoundError';
  }
}
