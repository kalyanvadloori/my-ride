import { describe, it } from 'vitest';
import assert from 'node:assert/strict';

import { RideStatus, VehicleType, type Ride } from './domain.js';
import { CANCELLATION_POLICY, canTransition, quoteCancellation } from './stateMachine.js';

const NOW = 1_700_000_000_000;

function makeRide(overrides: Partial<Ride> = {}): Ride {
  return {
    id: 'ride_1',
    riderId: 'rider_1',
    driverId: null,
    status: RideStatus.SEARCHING,
    vehicleType: VehicleType.BIKE,
    pickup: { lat: 17.4483, lng: 78.3915, label: 'Hitech City' },
    drop: { lat: 17.437, lng: 78.4483, label: 'Banjara Hills' },
    route: { distanceM: 8200, durationS: 1500, polyline: '' },
    estimatedFare: {
      baseFare: 20,
      distanceFare: 37,
      timeFare: 20,
      surgeMultiplier: 1,
      total: 77,
      currency: 'INR',
    },
    otp: '4821',
    offeredTo: [],
    createdAt: NOW,
    searchDeadline: NOW + 5 * 60 * 1000,
    ...overrides,
  };
}

describe('canTransition — happy path', () => {
  it('walks the full ride lifecycle', () => {
    assert.equal(canTransition(RideStatus.SEARCHING, RideStatus.ACCEPTED, 'driver').ok, true);
    assert.equal(canTransition(RideStatus.ACCEPTED, RideStatus.ARRIVED, 'driver').ok, true);
    assert.equal(canTransition(RideStatus.ARRIVED, RideStatus.ONGOING, 'driver').ok, true);
    assert.equal(canTransition(RideStatus.ONGOING, RideStatus.COMPLETED, 'driver').ok, true);
  });

  it('lets the system rematch after a driver drops out', () => {
    assert.equal(canTransition(RideStatus.ACCEPTED, RideStatus.SEARCHING, 'system').ok, true);
    assert.equal(canTransition(RideStatus.ARRIVED, RideStatus.SEARCHING, 'system').ok, true);
  });

  it('lets the system give up on an unmatched ride', () => {
    assert.equal(canTransition(RideStatus.SEARCHING, RideStatus.NO_DRIVERS_FOUND, 'system').ok, true);
    assert.equal(canTransition(RideStatus.SEARCHING, RideStatus.EXPIRED, 'system').ok, true);
  });
});

describe('canTransition — guards', () => {
  it('refuses to skip states', () => {
    assert.equal(canTransition(RideStatus.SEARCHING, RideStatus.ONGOING, 'driver').ok, false);
    assert.equal(canTransition(RideStatus.ACCEPTED, RideStatus.COMPLETED, 'driver').ok, false);
  });

  it('refuses transitions out of terminal states', () => {
    for (const terminal of [
      RideStatus.COMPLETED,
      RideStatus.CANCELLED_BY_RIDER,
      RideStatus.CANCELLED_BY_DRIVER,
      RideStatus.NO_DRIVERS_FOUND,
      RideStatus.EXPIRED,
    ]) {
      assert.equal(canTransition(terminal, RideStatus.ONGOING, 'driver').ok, false, terminal);
    }
  });

  it('refuses a no-op transition', () => {
    assert.equal(canTransition(RideStatus.ACCEPTED, RideStatus.ACCEPTED, 'driver').ok, false);
  });

  it('enforces which actor may act', () => {
    // A rider cannot accept their own ride, nor start it.
    assert.equal(canTransition(RideStatus.SEARCHING, RideStatus.ACCEPTED, 'rider').ok, false);
    assert.equal(canTransition(RideStatus.ARRIVED, RideStatus.ONGOING, 'rider').ok, false);
    // A driver cannot cancel on the rider's behalf.
    assert.equal(canTransition(RideStatus.ACCEPTED, RideStatus.CANCELLED_BY_RIDER, 'driver').ok, false);
  });

  it('blocks cancellation once the trip is underway', () => {
    assert.equal(canTransition(RideStatus.ONGOING, RideStatus.CANCELLED_BY_RIDER, 'rider').ok, false);
    assert.equal(canTransition(RideStatus.ONGOING, RideStatus.CANCELLED_BY_DRIVER, 'driver').ok, false);
  });

  it('blocks a driver cancelling a ride they never accepted', () => {
    assert.equal(canTransition(RideStatus.SEARCHING, RideStatus.CANCELLED_BY_DRIVER, 'driver').ok, false);
  });
});

describe('quoteCancellation', () => {
  it('is free while still searching', () => {
    const quote = quoteCancellation(makeRide(), 'rider', NOW);
    assert.equal(quote.allowed, true);
    assert.equal(quote.fee, 0);
  });

  it('is free inside the grace window after acceptance', () => {
    const ride = makeRide({ status: RideStatus.ACCEPTED, acceptedAt: NOW, driverId: 'd1' });
    const quote = quoteCancellation(ride, 'rider', NOW + 30_000);
    assert.equal(quote.fee, 0);
    assert.match(quote.message, /Free to cancel/);
  });

  it('charges the late fee once the grace window closes', () => {
    const ride = makeRide({ status: RideStatus.ACCEPTED, acceptedAt: NOW, driverId: 'd1' });
    const quote = quoteCancellation(ride, 'rider', NOW + CANCELLATION_POLICY.riderGraceMs + 1);
    assert.equal(quote.fee, CANCELLATION_POLICY.riderLateFee);
  });

  it('charges the no-show fee once the captain is waiting', () => {
    const ride = makeRide({
      status: RideStatus.ARRIVED,
      acceptedAt: NOW,
      arrivedAt: NOW + 60_000,
      driverId: 'd1',
    });
    const quote = quoteCancellation(ride, 'rider', NOW + 120_000);
    assert.equal(quote.fee, CANCELLATION_POLICY.riderNoShowFee);
  });

  it('never charges the driver money', () => {
    const ride = makeRide({ status: RideStatus.ARRIVED, acceptedAt: NOW, driverId: 'd1' });
    assert.equal(quoteCancellation(ride, 'driver', NOW).fee, 0);
  });

  it('disallows cancelling an in-progress ride', () => {
    const ride = makeRide({ status: RideStatus.ONGOING, startedAt: NOW, driverId: 'd1' });
    assert.equal(quoteCancellation(ride, 'rider', NOW + 60_000).allowed, false);
  });
});
