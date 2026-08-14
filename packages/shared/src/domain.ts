/**
 * Core domain model. Imported by both the API and the web app — this file is the
 * single source of truth for what a ride *is*. Change it here or not at all.
 */

export const RideStatus = {
  /** Created, matching loop running, no driver yet. */
  SEARCHING: 'SEARCHING',
  /** A driver took it and is heading to the pickup point. */
  ACCEPTED: 'ACCEPTED',
  /** Driver is at the pickup point, waiting for the rider + OTP. */
  ARRIVED: 'ARRIVED',
  /** OTP verified, wheels rolling. */
  ONGOING: 'ONGOING',
  /** Dropped off, fare settled. */
  COMPLETED: 'COMPLETED',
  CANCELLED_BY_RIDER: 'CANCELLED_BY_RIDER',
  CANCELLED_BY_DRIVER: 'CANCELLED_BY_DRIVER',
  /** Matching loop exhausted every nearby driver without an accept. */
  NO_DRIVERS_FOUND: 'NO_DRIVERS_FOUND',
  /** Sat in SEARCHING past the deadline (nobody was even online). */
  EXPIRED: 'EXPIRED',
} as const;

export type RideStatus = (typeof RideStatus)[keyof typeof RideStatus];

export const TERMINAL_STATUSES: readonly RideStatus[] = [
  RideStatus.COMPLETED,
  RideStatus.CANCELLED_BY_RIDER,
  RideStatus.CANCELLED_BY_DRIVER,
  RideStatus.NO_DRIVERS_FOUND,
  RideStatus.EXPIRED,
];

export function isTerminal(status: RideStatus): boolean {
  return TERMINAL_STATUSES.includes(status);
}

/** Who is attempting a transition. `system` covers timeouts and the matching loop. */
export type Actor = 'rider' | 'driver' | 'system';

export type UserRole = 'rider' | 'driver';

export const VehicleType = {
  BIKE: 'BIKE',
  AUTO: 'AUTO',
  CAB: 'CAB',
} as const;

export type VehicleType = (typeof VehicleType)[keyof typeof VehicleType];

export interface LatLng {
  lat: number;
  lng: number;
}

export interface Place extends LatLng {
  /** Human-readable label shown in the UI, e.g. "Hitech City Metro". */
  label: string;
  /** Full formatted address from the geocoder, if we have one. */
  address?: string;
}

export interface RouteSummary {
  /** Metres. */
  distanceM: number;
  /** Seconds. */
  durationS: number;
  /** Encoded polyline (OSRM polyline6) for drawing the path. */
  polyline: string;
}

export interface FareBreakdown {
  baseFare: number;
  distanceFare: number;
  timeFare: number;
  surgeMultiplier: number;
  /** Rounded total the rider actually pays. */
  total: number;
  currency: 'INR';
}

export interface DriverProfile {
  id: string;
  name: string;
  phone: string;
  photoUrl?: string;
  vehicleType: VehicleType;
  vehicleNumber: string;
  vehicleModel?: string;
  rating: number;
  totalRides: number;
}

export interface RiderProfile {
  id: string;
  name: string;
  phone: string;
  photoUrl?: string;
  rating: number;
}

export interface CancellationInfo {
  by: Actor;
  /** Status the ride was in when the cancel landed — drives the fee. */
  atStatus: RideStatus;
  reason?: string;
  /** Mock money for now; real charge once a gateway is wired in. */
  feeCharged: number;
  at: number;
}

export interface Ride {
  id: string;
  riderId: string;
  driverId: string | null;

  status: RideStatus;
  vehicleType: VehicleType;

  pickup: Place;
  drop: Place;

  /** Route as planned at booking time. */
  route: RouteSummary;
  /** Metres actually travelled, accumulated from the driver's GPS trail. */
  actualDistanceM?: number;

  estimatedFare: FareBreakdown;
  finalFare?: FareBreakdown;

  /** 4-digit code the rider reads out so the driver can start the trip. */
  otp: string;

  /** Drivers already offered this ride — never offer twice, includes rejectors. */
  offeredTo: string[];

  cancellation?: CancellationInfo;

  riderRating?: number;
  driverRating?: number;

  createdAt: number;
  acceptedAt?: number;
  arrivedAt?: number;
  startedAt?: number;
  endedAt?: number;
  /** SEARCHING past this timestamp becomes EXPIRED. */
  searchDeadline: number;
}

/** Live driver position, written to Realtime Database at /drivers_live/{driverId}. */
export interface DriverPresence {
  driverId: string;
  lat: number;
  lng: number;
  /** Degrees clockwise from north; used to rotate the marker. */
  heading: number;
  /** Geohash prefix used for the cheap proximity query. */
  geohash: string;
  vehicleType: VehicleType;
  isOnline: boolean;
  /** Null when free, set while the driver is on a ride. */
  activeRideId: string | null;
  updatedAt: number;
}
