/**
 * The ride state machine. This is the only place a ride's status is allowed to
 * change shape, and it deliberately has no Firebase / socket / HTTP dependency so
 * it can be unit-tested on its own.
 *
 * Note what is NOT here: a driver *rejecting an offer* is not a transition. The
 * ride stays in SEARCHING and the matching loop moves to the next driver. Only
 * accept / arrive / start / complete / cancel move the status.
 */

import { RideStatus, isTerminal, type Actor, type Ride } from './domain.js';

/** Which actors may perform each transition. Anything absent is forbidden. */
const TRANSITIONS: Record<RideStatus, Partial<Record<RideStatus, readonly Actor[]>>> = {
  [RideStatus.SEARCHING]: {
    [RideStatus.ACCEPTED]: ['driver'],
    [RideStatus.CANCELLED_BY_RIDER]: ['rider'],
    [RideStatus.NO_DRIVERS_FOUND]: ['system'],
    [RideStatus.EXPIRED]: ['system'],
  },
  [RideStatus.ACCEPTED]: {
    [RideStatus.ARRIVED]: ['driver'],
    [RideStatus.CANCELLED_BY_RIDER]: ['rider'],
    [RideStatus.CANCELLED_BY_DRIVER]: ['driver'],
    // Driver cancelled or went dark -> back into the pool, rematch.
    [RideStatus.SEARCHING]: ['system'],
  },
  [RideStatus.ARRIVED]: {
    [RideStatus.ONGOING]: ['driver'],
    [RideStatus.CANCELLED_BY_RIDER]: ['rider'],
    [RideStatus.CANCELLED_BY_DRIVER]: ['driver'],
    [RideStatus.SEARCHING]: ['system'],
  },
  [RideStatus.ONGOING]: {
    // No cancellation once the OTP is verified — the trip ends, it doesn't vanish.
    [RideStatus.COMPLETED]: ['driver'],
  },
  [RideStatus.COMPLETED]: {},
  [RideStatus.CANCELLED_BY_RIDER]: {},
  [RideStatus.CANCELLED_BY_DRIVER]: {},
  [RideStatus.NO_DRIVERS_FOUND]: {},
  [RideStatus.EXPIRED]: {},
};

export interface TransitionCheck {
  ok: boolean;
  reason?: string;
}

export function canTransition(from: RideStatus, to: RideStatus, actor: Actor): TransitionCheck {
  if (from === to) {
    return { ok: false, reason: `Ride is already ${from}` };
  }
  if (isTerminal(from)) {
    return { ok: false, reason: `Ride is already finished (${from})` };
  }

  const allowedActors = TRANSITIONS[from][to];
  if (!allowedActors) {
    return { ok: false, reason: `Cannot go from ${from} to ${to}` };
  }
  if (!allowedActors.includes(actor)) {
    return { ok: false, reason: `A ${actor} cannot move a ride from ${from} to ${to}` };
  }
  return { ok: true };
}

export class RideTransitionError extends Error {
  readonly code = 'INVALID_TRANSITION';
  constructor(message: string) {
    super(message);
    this.name = 'RideTransitionError';
  }
}

/** Throwing variant, for use inside the Firestore transaction on the server. */
export function assertTransition(from: RideStatus, to: RideStatus, actor: Actor): void {
  const check = canTransition(from, to, actor);
  if (!check.ok) throw new RideTransitionError(check.reason ?? 'Invalid transition');
}

/* ------------------------------------------------------------------ *
 * Cancellation policy
 * ------------------------------------------------------------------ */

export const CANCELLATION_POLICY = {
  /** Free-cancel window after a driver accepts, in ms. */
  riderGraceMs: 2 * 60 * 1000,
  /** Charged if the rider cancels after the grace window, before pickup. */
  riderLateFee: 20,
  /** Charged if the rider cancels while the driver is already waiting. */
  riderNoShowFee: 30,
  /** Drivers aren't charged money — repeated cancels cost them ride priority. */
  driverFee: 0,
} as const;

export interface CancellationQuote {
  allowed: boolean;
  fee: number;
  /** Rider-facing copy for the confirm dialog. */
  message: string;
}

/**
 * What it costs to cancel *right now*. The UI calls this to render the confirm
 * dialog; the server calls it again at cancel time so the client can't lie.
 */
export function quoteCancellation(ride: Ride, actor: Actor, now: number): CancellationQuote {
  const target =
    actor === 'rider' ? RideStatus.CANCELLED_BY_RIDER : RideStatus.CANCELLED_BY_DRIVER;
  const check = canTransition(ride.status, target, actor);

  if (!check.ok) {
    return { allowed: false, fee: 0, message: check.reason ?? 'This ride can no longer be cancelled' };
  }

  if (actor === 'driver') {
    return {
      allowed: true,
      fee: CANCELLATION_POLICY.driverFee,
      message: 'Cancelling too often lowers your ride priority. Cancel anyway?',
    };
  }

  if (ride.status === RideStatus.SEARCHING) {
    return { allowed: true, fee: 0, message: 'No driver assigned yet — cancelling is free.' };
  }

  if (ride.status === RideStatus.ARRIVED) {
    return {
      allowed: true,
      fee: CANCELLATION_POLICY.riderNoShowFee,
      message: `Your captain is already waiting. Cancelling now costs ₹${CANCELLATION_POLICY.riderNoShowFee}.`,
    };
  }

  // ACCEPTED — free inside the grace window, charged after.
  const since = now - (ride.acceptedAt ?? now);
  if (since <= CANCELLATION_POLICY.riderGraceMs) {
    const secondsLeft = Math.ceil((CANCELLATION_POLICY.riderGraceMs - since) / 1000);
    return {
      allowed: true,
      fee: 0,
      message: `Free to cancel for another ${secondsLeft}s.`,
    };
  }
  return {
    allowed: true,
    fee: CANCELLATION_POLICY.riderLateFee,
    message: `Your captain is on the way. Cancelling now costs ₹${CANCELLATION_POLICY.riderLateFee}.`,
  };
}
