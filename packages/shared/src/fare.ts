import { VehicleType, type FareBreakdown } from './domain.js';

interface FareCard {
  baseFare: number;
  /** Distance covered by the base fare, in km. */
  baseKm: number;
  perKm: number;
  perMin: number;
  minFare: number;
}

/** Roughly Rapido-shaped Indian pricing. Tune freely — nothing else depends on the values. */
export const FARE_CARDS: Record<VehicleType, FareCard> = {
  [VehicleType.BIKE]: { baseFare: 20, baseKm: 2, perKm: 6, perMin: 0.8, minFare: 25 },
  [VehicleType.AUTO]: { baseFare: 30, baseKm: 2, perKm: 11, perMin: 1.2, minFare: 40 },
  [VehicleType.CAB]: { baseFare: 50, baseKm: 2, perKm: 16, perMin: 1.8, minFare: 80 },
};

export const VEHICLE_LABEL: Record<VehicleType, string> = {
  [VehicleType.BIKE]: 'Bike',
  [VehicleType.AUTO]: 'Auto',
  [VehicleType.CAB]: 'Cab',
};

/** Seats/typical capacity shown on the vehicle picker. */
export const VEHICLE_CAPACITY: Record<VehicleType, string> = {
  [VehicleType.BIKE]: '1 seat',
  [VehicleType.AUTO]: '3 seats',
  [VehicleType.CAB]: '4 seats',
};

export function calculateFare(
  distanceM: number,
  durationS: number,
  vehicleType: VehicleType,
  surgeMultiplier = 1,
): FareBreakdown {
  const card = FARE_CARDS[vehicleType];
  const km = distanceM / 1000;
  const minutes = durationS / 60;

  const chargeableKm = Math.max(0, km - card.baseKm);
  const distanceFare = chargeableKm * card.perKm;
  const timeFare = minutes * card.perMin;

  const subtotal = (card.baseFare + distanceFare + timeFare) * surgeMultiplier;
  const total = Math.max(card.minFare, Math.round(subtotal));

  return {
    baseFare: card.baseFare,
    distanceFare: Math.round(distanceFare),
    timeFare: Math.round(timeFare),
    surgeMultiplier,
    total,
    currency: 'INR',
  };
}

export function formatFare(amount: number): string {
  return `₹${Math.round(amount)}`;
}

export function formatDistance(metres: number): string {
  return metres < 1000 ? `${Math.round(metres)} m` : `${(metres / 1000).toFixed(1)} km`;
}

export function formatDuration(seconds: number): string {
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins} min`;
  const hours = Math.floor(mins / 60);
  return `${hours} hr ${mins % 60} min`;
}
