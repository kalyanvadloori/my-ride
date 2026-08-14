import { readFileSync } from 'node:fs';
import { cert, getApps, initializeApp, type ServiceAccount } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { getDatabase, type Database } from 'firebase-admin/database';

import type { DriverPresence, DriverProfile, Ride, RiderProfile } from '@my-ride/shared';
import { config } from '../config.js';
import { NotFoundError, type Store } from './types.js';

/** U+F8FF — the highest code point Firebase sorts, i.e. the top of a prefix scan. */
const HIGH_CODE_POINT = String.fromCharCode(0xf8ff);

/**
 * Firestore holds ride documents and profiles. Live driver positions go to the
 * Realtime Database instead — a driver pinging every 4s would burn through
 * Firestore's free write quota in an afternoon, while RTDB bills by bandwidth
 * and does not care.
 */
export class FirebaseStore implements Store {
  readonly driver = 'firebase' as const;

  private db: Firestore;
  private rtdb: Database;

  constructor() {
    if (getApps().length === 0) {
      initializeApp({
        credential: cert(loadServiceAccount()),
        databaseURL: config.firebase.databaseUrl,
      });
    }
    this.db = getFirestore();
    this.rtdb = getDatabase();
  }

  private get rides() {
    return this.db.collection('rides');
  }

  async createRide(ride: Ride): Promise<Ride> {
    await this.rides.doc(ride.id).set(ride);
    return ride;
  }

  async getRide(rideId: string): Promise<Ride | null> {
    const snap = await this.rides.doc(rideId).get();
    return snap.exists ? (snap.data() as Ride) : null;
  }

  async listRidesForUser(userId: string, role: 'rider' | 'driver', limit = 20): Promise<Ride[]> {
    const snap = await this.rides
      .where(role === 'rider' ? 'riderId' : 'driverId', '==', userId)
      .orderBy('createdAt', 'desc')
      .limit(limit)
      .get();
    return snap.docs.map((d) => d.data() as Ride);
  }

  /** The accept race is resolved here: the loser's transaction re-reads ACCEPTED and throws. */
  async updateRide(rideId: string, mutate: (current: Ride) => Ride): Promise<Ride> {
    const ref = this.rides.doc(rideId);
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw new NotFoundError(`Ride ${rideId}`);
      const next = mutate(snap.data() as Ride);
      tx.set(ref, next);
      return next;
    });
  }

  private presenceRef(driverId: string) {
    return this.rtdb.ref(`drivers_live/${driverId}`);
  }

  async setPresence(presence: DriverPresence): Promise<void> {
    await this.presenceRef(presence.driverId).set(presence);
  }

  async clearPresence(driverId: string): Promise<void> {
    await this.presenceRef(driverId).update({ isOnline: false, updatedAt: Date.now() });
  }

  async getPresence(driverId: string): Promise<DriverPresence | null> {
    const snap = await this.presenceRef(driverId).get();
    return snap.exists() ? (snap.val() as DriverPresence) : null;
  }

  async findPresenceByPrefixes(prefixes: string[]): Promise<DriverPresence[]> {
    const results = await Promise.all(
      prefixes.map((prefix) =>
        this.rtdb
          .ref('drivers_live')
          .orderByChild('geohash')
          // startAt(p) .. endAt(p + HIGH_CODE_POINT) is Firebase's prefix-scan idiom.
          .startAt(prefix)
          .endAt(prefix + HIGH_CODE_POINT)
          .get(),
      ),
    );

    // Prefixes are neighbours and overlap at the edges — dedupe by driverId.
    const byId = new Map<string, DriverPresence>();
    for (const snap of results) {
      snap.forEach((child) => {
        const presence = child.val() as DriverPresence;
        if (presence?.isOnline) byId.set(presence.driverId, presence);
        return false;
      });
    }
    return [...byId.values()];
  }

  async getDriver(driverId: string): Promise<DriverProfile | null> {
    const snap = await this.db.collection('drivers').doc(driverId).get();
    return snap.exists ? (snap.data() as DriverProfile) : null;
  }

  async getRider(riderId: string): Promise<RiderProfile | null> {
    const snap = await this.db.collection('riders').doc(riderId).get();
    return snap.exists ? (snap.data() as RiderProfile) : null;
  }

  async upsertDriver(driver: DriverProfile): Promise<void> {
    await this.db.collection('drivers').doc(driver.id).set(driver, { merge: true });
  }

  async upsertRider(rider: RiderProfile): Promise<void> {
    await this.db.collection('riders').doc(rider.id).set(rider, { merge: true });
  }
}

function loadServiceAccount(): ServiceAccount {
  const raw = config.firebase.serviceAccount;
  if (!raw) {
    throw new Error(
      'STORAGE_DRIVER=firebase but FIREBASE_SERVICE_ACCOUNT is unset. ' +
        'Point it at a service account JSON file, or switch back to STORAGE_DRIVER=memory.',
    );
  }
  // Accept either a path to the JSON file or the JSON pasted inline.
  const json = raw.trim().startsWith('{') ? raw : readFileSync(raw, 'utf8');
  return JSON.parse(json) as ServiceAccount;
}
