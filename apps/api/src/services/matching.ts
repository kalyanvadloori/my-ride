import {
  RideStatus,
  coveringPrefixes,
  haversineM,
  type DriverPresence,
  type Ride,
  type RideOffer,
} from '@my-ride/shared';

import { config } from '../config.js';
import { getStore } from '../store/index.js';
import { acceptRide, getRideOrThrow, recordOffer, failRide } from './rideService.js';

/**
 * How the matcher talks to the socket layer. Keeping it an interface stops this
 * file from importing the server, which would make the loop untestable.
 */
export interface MatchNotifier {
  offerToDriver(driverId: string, offer: RideOffer): void;
  revokeOffer(driverId: string, rideId: string, reason: 'taken' | 'cancelled' | 'timeout'): void;
  rideUpdated(ride: Ride): void;
  matchingProgress(rideId: string, driversTried: number, searching: boolean): void;
}

type OfferOutcome = 'accepted' | 'rejected' | 'timeout' | 'aborted';

interface PendingOffer {
  driverId: string;
  settle: (outcome: OfferOutcome) => void;
}

/**
 * Offers a ride to nearby drivers one at a time, nearest first.
 *
 * Sequential rather than broadcast: broadcasting is simpler but produces the
 * accept race and a miserable driver experience where four people tap and three
 * lose. One offer at a time, 15s each, next driver on reject or timeout.
 *
 * Cancellation matters as much as matching. A rider cancelling mid-search must
 * interrupt the `await` between offers, which is what the AbortController is for
 * — without it the loop keeps offering a ride that no longer exists.
 */
export class MatchingEngine {
  private runs = new Map<string, AbortController>();
  private pending = new Map<string, PendingOffer>();

  constructor(private notifier: MatchNotifier) {}

  /** Fire-and-forget: the loop runs in the background while the HTTP call returns. */
  start(ride: Ride): void {
    if (this.runs.has(ride.id)) return;
    const controller = new AbortController();
    this.runs.set(ride.id, controller);

    void this.run(ride.id, controller.signal)
      .catch((err) => {
        console.error(`[matching] ${ride.id} failed:`, err);
      })
      .finally(() => {
        this.runs.delete(ride.id);
      });
  }

  /** Rider cancelled, or the ride otherwise left SEARCHING. Interrupts the loop. */
  stop(rideId: string, reason: 'taken' | 'cancelled' | 'timeout' = 'cancelled'): void {
    const pending = this.pending.get(rideId);
    if (pending) {
      this.notifier.revokeOffer(pending.driverId, rideId, reason);
      this.pending.delete(rideId);
      pending.settle('aborted');
    }
    this.runs.get(rideId)?.abort();
    this.runs.delete(rideId);
  }

  /** Called by the socket layer when a driver taps Accept. */
  async handleAccept(rideId: string, driverId: string): Promise<Ride> {
    const ride = await acceptRide(rideId, driverId);
    // Settle before stopping so the loop sees 'accepted' rather than 'aborted'.
    const pending = this.pending.get(rideId);
    if (pending?.driverId === driverId) {
      this.pending.delete(rideId);
      pending.settle('accepted');
    }
    this.runs.get(rideId)?.abort();
    this.runs.delete(rideId);
    return ride;
  }

  /** Called when a driver taps Reject. Not a status change — just move on. */
  handleReject(rideId: string, driverId: string): void {
    const pending = this.pending.get(rideId);
    if (pending?.driverId !== driverId) return;
    this.pending.delete(rideId);
    pending.settle('rejected');
  }

  private async run(rideId: string, signal: AbortSignal): Promise<void> {
    const store = getStore();
    let driversTried = 0;

    for (let round = 0; round < config.matching.maxRounds; round++) {
      if (signal.aborted) return;

      const ride = await getRideOrThrow(rideId);
      if (ride.status !== RideStatus.SEARCHING) return;
      if (Date.now() > ride.searchDeadline) {
        await this.finish(rideId, RideStatus.EXPIRED);
        return;
      }

      // Widen the net each round: 3km, then 6km, then 9km.
      const radiusM = config.matching.searchRadiusM * (round + 1);
      const candidates = await this.findCandidates(ride, radiusM);

      for (const candidate of candidates) {
        if (signal.aborted) return;

        // Re-read every iteration: the rider may have cancelled while we waited.
        const fresh = await getRideOrThrow(rideId);
        if (fresh.status !== RideStatus.SEARCHING) return;

        driversTried++;
        this.notifier.matchingProgress(rideId, driversTried, true);

        const outcome = await this.offer(fresh, candidate, signal);
        if (outcome === 'accepted' || outcome === 'aborted') return;

        // Rejected or timed out — never ask this driver about this ride again.
        await recordOffer(rideId, candidate.presence.driverId);
        if (outcome === 'timeout') {
          this.notifier.revokeOffer(candidate.presence.driverId, rideId, 'timeout');
        }
      }

      // Nobody in this radius. Pause briefly before widening — drivers come online.
      if (round < config.matching.maxRounds - 1) {
        await delay(2_000, signal);
      }
    }

    if (!signal.aborted) {
      await this.finish(rideId, RideStatus.NO_DRIVERS_FOUND);
    }
  }

  private async finish(
    rideId: string,
    outcome: typeof RideStatus.NO_DRIVERS_FOUND | typeof RideStatus.EXPIRED,
  ): Promise<void> {
    const ride = await failRide(rideId, outcome);
    this.notifier.matchingProgress(rideId, 0, false);
    this.notifier.rideUpdated(ride);
  }

  /** Online, free, right vehicle, fresh ping, not already asked — nearest first. */
  private async findCandidates(
    ride: Ride,
    radiusM: number,
  ): Promise<Array<{ presence: DriverPresence; distanceM: number }>> {
    const prefixes = coveringPrefixes(ride.pickup, radiusM);
    const nearby = await getStore().findPresenceByPrefixes(prefixes);
    const now = Date.now();

    return nearby
      .filter((p) => p.isOnline)
      .filter((p) => p.vehicleType === ride.vehicleType)
      .filter((p) => !p.activeRideId)
      .filter((p) => !ride.offeredTo.includes(p.driverId))
      .filter((p) => now - p.updatedAt < config.matching.presenceStaleMs)
      .map((presence) => ({ presence, distanceM: haversineM(ride.pickup, presence) }))
      .filter((c) => c.distanceM <= radiusM)
      .sort((a, b) => a.distanceM - b.distanceM);
  }

  /** Send one offer and wait out the response window. */
  private async offer(
    ride: Ride,
    candidate: { presence: DriverPresence; distanceM: number },
    signal: AbortSignal,
  ): Promise<OfferOutcome> {
    const driverId = candidate.presence.driverId;
    const rider = await getStore().getRider(ride.riderId);

    const offer: RideOffer = {
      rideId: ride.id,
      rider: { name: rider?.name ?? 'Rider', rating: rider?.rating ?? 5 },
      pickup: ride.pickup,
      drop: ride.drop,
      route: ride.route,
      fare: ride.estimatedFare.total,
      vehicleType: ride.vehicleType,
      pickupDistanceM: Math.round(candidate.distanceM),
      expiresInMs: config.matching.offerTimeoutMs,
      offeredAt: Date.now(),
    };

    return new Promise<OfferOutcome>((resolve) => {
      let settled = false;
      const settle = (outcome: OfferOutcome) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal.removeEventListener('abort', onAbort);
        this.pending.delete(ride.id);
        resolve(outcome);
      };

      const onAbort = () => settle('aborted');
      const timer = setTimeout(() => settle('timeout'), config.matching.offerTimeoutMs);

      signal.addEventListener('abort', onAbort, { once: true });
      this.pending.set(ride.id, { driverId, settle });

      this.notifier.offerToDriver(driverId, offer);
    });
  }
}

function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(done, ms);
    function done() {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    }
    signal.addEventListener('abort', done, { once: true });
  });
}
