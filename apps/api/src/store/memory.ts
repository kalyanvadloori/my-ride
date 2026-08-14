import type { DriverPresence, DriverProfile, Ride, RiderProfile } from '@my-ride/shared';
import { NotFoundError, type Store } from './types.js';

/**
 * In-memory store. Node runs one JS thread, so every `updateRide` body is already
 * atomic with respect to other handlers — the accept race is safe here for free.
 * State is lost on restart, which is exactly what you want while developing.
 */
export class MemoryStore implements Store {
  readonly driver = 'memory' as const;

  private rides = new Map<string, Ride>();
  private presence = new Map<string, DriverPresence>();
  private drivers = new Map<string, DriverProfile>();
  private riders = new Map<string, RiderProfile>();

  async createRide(ride: Ride): Promise<Ride> {
    this.rides.set(ride.id, ride);
    return ride;
  }

  async getRide(rideId: string): Promise<Ride | null> {
    return this.rides.get(rideId) ?? null;
  }

  async listRidesForUser(userId: string, role: 'rider' | 'driver', limit = 20): Promise<Ride[]> {
    return [...this.rides.values()]
      .filter((r) => (role === 'rider' ? r.riderId === userId : r.driverId === userId))
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, limit);
  }

  async updateRide(rideId: string, mutate: (current: Ride) => Ride): Promise<Ride> {
    const current = this.rides.get(rideId);
    if (!current) throw new NotFoundError(`Ride ${rideId}`);
    const next = mutate(current);
    this.rides.set(rideId, next);
    return next;
  }

  async setPresence(presence: DriverPresence): Promise<void> {
    this.presence.set(presence.driverId, presence);
  }

  async clearPresence(driverId: string): Promise<void> {
    const existing = this.presence.get(driverId);
    if (existing) {
      this.presence.set(driverId, { ...existing, isOnline: false, updatedAt: Date.now() });
    }
  }

  async getPresence(driverId: string): Promise<DriverPresence | null> {
    return this.presence.get(driverId) ?? null;
  }

  async findPresenceByPrefixes(prefixes: string[]): Promise<DriverPresence[]> {
    return [...this.presence.values()].filter(
      (p) => p.isOnline && prefixes.some((prefix) => p.geohash.startsWith(prefix)),
    );
  }

  async getDriver(driverId: string): Promise<DriverProfile | null> {
    return this.drivers.get(driverId) ?? null;
  }

  async getRider(riderId: string): Promise<RiderProfile | null> {
    return this.riders.get(riderId) ?? null;
  }

  async upsertDriver(driver: DriverProfile): Promise<void> {
    this.drivers.set(driver.id, driver);
  }

  async upsertRider(rider: RiderProfile): Promise<void> {
    this.riders.set(rider.id, rider);
  }
}
