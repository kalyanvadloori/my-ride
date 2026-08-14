/**
 * Socket.IO contract. Both ends import these interfaces and get compile-time
 * errors on any mismatch — the class of bug that otherwise only shows up at 2am
 * with two phones in your hands.
 */

import type {
  DriverProfile,
  LatLng,
  Place,
  Ride,
  RideStatus,
  RiderProfile,
  RouteSummary,
  VehicleType,
} from './domain.js';

/** A ride offered to one driver, with everything their card needs to render. */
export interface RideOffer {
  rideId: string;
  rider: Pick<RiderProfile, 'name' | 'rating'>;
  pickup: Place;
  drop: Place;
  route: RouteSummary;
  fare: number;
  vehicleType: VehicleType;
  /** Metres from the driver's current position to the pickup point. */
  pickupDistanceM: number;
  /** How long the driver has to respond, in ms. Drives the countdown ring. */
  expiresInMs: number;
  offeredAt: number;
}

/** Ride plus the joined profiles, which is what every screen actually renders. */
export interface RideView extends Ride {
  driver?: DriverProfile | null;
  rider?: RiderProfile | null;
}

/** Server → client. */
export interface ServerToClientEvents {
  'ride:offer': (offer: RideOffer) => void;
  /** The offer is gone — taken by someone else, cancelled, or timed out. */
  'ride:offer_revoked': (payload: { rideId: string; reason: 'taken' | 'cancelled' | 'timeout' }) => void;
  /** Any status change. The single event every screen reacts to. */
  'ride:update': (ride: RideView) => void;
  /** Driver position relay for riders not subscribed to RTDB directly. */
  'ride:driver_location': (payload: { rideId: string; at: LatLng; heading: number }) => void;
  'ride:eta': (payload: { rideId: string; etaSeconds: number; distanceM: number }) => void;
  'matching:progress': (payload: { rideId: string; driversTried: number; searching: boolean }) => void;
  error: (payload: { code: string; message: string }) => void;
}

/** Acknowledgement shape for every client→server call. */
export type Ack<T = void> =
  | { ok: true; data: T }
  | { ok: false; code: string; message: string };

/** Client → server. */
export interface ClientToServerEvents {
  'driver:go_online': (payload: { at: LatLng; vehicleType: VehicleType }, ack: (r: Ack) => void) => void;
  'driver:go_offline': (ack: (r: Ack) => void) => void;
  'driver:location': (payload: { at: LatLng; heading: number }) => void;

  'ride:accept': (payload: { rideId: string }, ack: (r: Ack<RideView>) => void) => void;
  'ride:reject': (payload: { rideId: string }, ack: (r: Ack) => void) => void;
  'ride:arrived': (payload: { rideId: string }, ack: (r: Ack<RideView>) => void) => void;
  'ride:start': (payload: { rideId: string; otp: string }, ack: (r: Ack<RideView>) => void) => void;
  'ride:complete': (
    payload: { rideId: string; actualDistanceM: number },
    ack: (r: Ack<RideView>) => void,
  ) => void;
  'ride:cancel': (
    payload: { rideId: string; reason?: string },
    ack: (r: Ack<RideView>) => void,
  ) => void;

  'ride:subscribe': (payload: { rideId: string }, ack: (r: Ack<RideView>) => void) => void;
}

export interface SocketData {
  userId: string;
  role: 'rider' | 'driver';
}

/** Room helpers — keep the naming in one place so a typo can't split a room. */
export const room = {
  ride: (rideId: string) => `ride:${rideId}`,
  user: (userId: string) => `user:${userId}`,
} as const;

/** Rider-facing copy for each status. Used by the tracking screen's header. */
export const STATUS_COPY: Record<RideStatus, { title: string; subtitle: string }> = {
  SEARCHING: { title: 'Finding your ride', subtitle: 'Connecting you with nearby captains' },
  ACCEPTED: { title: 'Captain on the way', subtitle: 'Meet them at your pickup point' },
  ARRIVED: { title: 'Captain has arrived', subtitle: 'Share your OTP to start the ride' },
  ONGOING: { title: 'On the way', subtitle: 'Enjoy your ride' },
  COMPLETED: { title: 'Ride completed', subtitle: 'Hope you had a great trip' },
  CANCELLED_BY_RIDER: { title: 'Ride cancelled', subtitle: 'You cancelled this ride' },
  CANCELLED_BY_DRIVER: { title: 'Captain cancelled', subtitle: 'Sorry about that — book again' },
  NO_DRIVERS_FOUND: { title: 'No captains available', subtitle: 'Try again in a moment' },
  EXPIRED: { title: 'Request expired', subtitle: 'Nobody was available nearby' },
};
