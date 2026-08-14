import { nanoid } from 'nanoid';
import {
  RideStatus,
  assertTransition,
  calculateFare,
  quoteCancellation,
  type Place,
  type Ride,
  type RideView,
  type VehicleType,
} from '@my-ride/shared';

import { config } from '../config.js';
import { getStore } from '../store/index.js';
import { getRoute } from './routing.js';

export class RideError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'RideError';
  }
}

function otp(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

/** Attach the driver/rider profiles every screen needs to render. */
export async function toRideView(ride: Ride): Promise<RideView> {
  const store = getStore();
  const [driver, rider] = await Promise.all([
    ride.driverId ? store.getDriver(ride.driverId) : Promise.resolve(null),
    store.getRider(ride.riderId),
  ]);
  return { ...ride, driver, rider };
}

export async function createRide(input: {
  riderId: string;
  pickup: Place;
  drop: Place;
  vehicleType: VehicleType;
}): Promise<Ride> {
  const route = await getRoute(input.pickup, input.drop);
  // Recomputed server-side on purpose — the client's estimate is a display value,
  // never the source of truth for what someone gets charged.
  const estimatedFare = calculateFare(route.distanceM, route.durationS, input.vehicleType);
  const now = Date.now();

  const ride: Ride = {
    id: `ride_${nanoid(12)}`,
    riderId: input.riderId,
    driverId: null,
    status: RideStatus.SEARCHING,
    vehicleType: input.vehicleType,
    pickup: input.pickup,
    drop: input.drop,
    route,
    estimatedFare,
    otp: otp(),
    offeredTo: [],
    createdAt: now,
    searchDeadline: now + config.matching.searchDeadlineMs,
  };

  return getStore().createRide(ride);
}

export async function getRideOrThrow(rideId: string): Promise<Ride> {
  const ride = await getStore().getRide(rideId);
  if (!ride) throw new RideError('NOT_FOUND', 'Ride not found');
  return ride;
}

/**
 * Atomic accept. Two drivers tapping at the same instant both land here; the
 * transition guard inside the transaction rejects whichever one reads a ride
 * that is no longer SEARCHING.
 */
export async function acceptRide(rideId: string, driverId: string): Promise<Ride> {
  return getStore().updateRide(rideId, (current) => {
    if (current.status !== RideStatus.SEARCHING) {
      throw new RideError('RIDE_TAKEN', 'This ride is no longer available');
    }
    assertTransition(current.status, RideStatus.ACCEPTED, 'driver');
    return {
      ...current,
      status: RideStatus.ACCEPTED,
      driverId,
      acceptedAt: Date.now(),
      offeredTo: current.offeredTo.includes(driverId)
        ? current.offeredTo
        : [...current.offeredTo, driverId],
    };
  });
}

/** A rejection is not a status change — it only records that we already asked. */
export async function recordOffer(rideId: string, driverId: string): Promise<void> {
  await getStore().updateRide(rideId, (current) => ({
    ...current,
    offeredTo: current.offeredTo.includes(driverId)
      ? current.offeredTo
      : [...current.offeredTo, driverId],
  }));
}

export async function markArrived(rideId: string, driverId: string): Promise<Ride> {
  return getStore().updateRide(rideId, (current) => {
    assertDriverOwnsRide(current, driverId);
    assertTransition(current.status, RideStatus.ARRIVED, 'driver');
    return { ...current, status: RideStatus.ARRIVED, arrivedAt: Date.now() };
  });
}

export async function startRide(rideId: string, driverId: string, code: string): Promise<Ride> {
  return getStore().updateRide(rideId, (current) => {
    assertDriverOwnsRide(current, driverId);
    if (current.otp !== code.trim()) {
      throw new RideError('BAD_OTP', 'That OTP does not match. Ask the rider to read it again.');
    }
    assertTransition(current.status, RideStatus.ONGOING, 'driver');
    return { ...current, status: RideStatus.ONGOING, startedAt: Date.now() };
  });
}

export async function completeRide(
  rideId: string,
  driverId: string,
  actualDistanceM: number,
): Promise<Ride> {
  return getStore().updateRide(rideId, (current) => {
    assertDriverOwnsRide(current, driverId);
    assertTransition(current.status, RideStatus.COMPLETED, 'driver');

    const endedAt = Date.now();
    const durationS = Math.max(60, Math.round((endedAt - (current.startedAt ?? endedAt)) / 1000));
    // Bill the distance actually travelled, but never less than the quote's
    // distance-independent floor, and never a surprise below the estimate's base.
    const billableM = Math.max(actualDistanceM, 0);
    const finalFare = calculateFare(billableM, durationS, current.vehicleType);

    return {
      ...current,
      status: RideStatus.COMPLETED,
      actualDistanceM: billableM,
      finalFare,
      endedAt,
    };
  });
}

/**
 * Rider or driver cancels. The fee is re-quoted here rather than trusted from the
 * client, and the ride's status at cancel time is stored so the reason survives.
 */
export async function cancelRide(
  rideId: string,
  actor: 'rider' | 'driver',
  actorId: string,
  reason?: string,
): Promise<Ride> {
  return getStore().updateRide(rideId, (current) => {
    if (actor === 'rider' && current.riderId !== actorId) {
      throw new RideError('FORBIDDEN', 'This is not your ride');
    }
    if (actor === 'driver') assertDriverOwnsRide(current, actorId);

    const quote = quoteCancellation(current, actor, Date.now());
    if (!quote.allowed) throw new RideError('CANNOT_CANCEL', quote.message);

    const target =
      actor === 'rider' ? RideStatus.CANCELLED_BY_RIDER : RideStatus.CANCELLED_BY_DRIVER;
    assertTransition(current.status, target, actor);

    return {
      ...current,
      status: target,
      cancellation: {
        by: actor,
        atStatus: current.status,
        reason,
        feeCharged: quote.fee,
        at: Date.now(),
      },
    };
  });
}

/**
 * Driver bailed after accepting — put the ride back in the pool instead of
 * failing it, and remember the driver so the matcher never re-offers to them.
 */
export async function requeueRide(rideId: string, droppedDriverId: string): Promise<Ride> {
  return getStore().updateRide(rideId, (current) => {
    assertTransition(current.status, RideStatus.SEARCHING, 'system');
    return {
      ...current,
      status: RideStatus.SEARCHING,
      driverId: null,
      acceptedAt: undefined,
      arrivedAt: undefined,
      offeredTo: current.offeredTo.includes(droppedDriverId)
        ? current.offeredTo
        : [...current.offeredTo, droppedDriverId],
      searchDeadline: Date.now() + config.matching.searchDeadlineMs,
    };
  });
}

/** Matching gave up, or the request sat unmatched past its deadline. */
export async function failRide(
  rideId: string,
  outcome: typeof RideStatus.NO_DRIVERS_FOUND | typeof RideStatus.EXPIRED,
): Promise<Ride> {
  return getStore().updateRide(rideId, (current) => {
    assertTransition(current.status, outcome, 'system');
    return { ...current, status: outcome };
  });
}

function assertDriverOwnsRide(ride: Ride, driverId: string): void {
  if (ride.driverId !== driverId) {
    throw new RideError('FORBIDDEN', 'You are not assigned to this ride');
  }
}
