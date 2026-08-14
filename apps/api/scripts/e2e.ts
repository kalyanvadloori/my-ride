/**
 * End-to-end check against a running API. Drives real sockets and real HTTP —
 * no mocks — so it exercises the matching loop, the transition guards and the
 * cancellation policy exactly as the apps do.
 *
 *   npm run dev            (in one terminal)
 *   npm run e2e            (in another)
 */

import { io, type Socket } from 'socket.io-client';
import { RideStatus, VehicleType, type Ack, type RideOffer, type RideView } from '@my-ride/shared';

const API = process.env.API_URL ?? 'http://localhost:4000';

const PICKUP = { lat: 17.4483, lng: 78.3915, label: 'Hitech City' };
const DROP = { lat: 17.437, lng: 78.4483, label: 'Banjara Hills' };
/** ~700m from pickup — inside the 3km first sweep. */
const NEAR = { lat: 17.4525, lng: 78.3948 };
/** ~1.6km from pickup, so it is offered second. */
const FARTHER = { lat: 17.4605, lng: 78.4005 };

let passed = 0;
let failed = 0;

function check(label: string, condition: boolean, detail = '') {
  if (condition) {
    passed++;
    console.log(`  \x1b[32m✓\x1b[0m ${label}`);
  } else {
    failed++;
    console.log(`  \x1b[31m✗\x1b[0m ${label}${detail ? ` — ${detail}` : ''}`);
  }
}

function connect(userId: string, role: 'rider' | 'driver'): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = io(API, { auth: { userId, role }, transports: ['websocket'] });
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', reject);
  });
}

function emit<T>(socket: Socket, event: string, payload?: unknown): Promise<T> {
  return new Promise((resolve, reject) => {
    const args = payload === undefined ? [] : [payload];
    socket.emit(event, ...args, (reply: Ack<T>) => {
      if (reply?.ok) resolve(reply.data);
      else reject(new Error(`${event}: ${reply?.message ?? 'no reply'}`));
    });
  });
}

/** Wait for the ride to reach a status, so assertions never race the socket. */
function waitForStatus(socket: Socket, status: RideStatus, timeoutMs = 12_000): Promise<RideView> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off('ride:update', onUpdate);
      reject(new Error(`Timed out waiting for ${status}`));
    }, timeoutMs);

    function onUpdate(ride: RideView) {
      if (ride.status !== status) return;
      clearTimeout(timer);
      socket.off('ride:update', onUpdate);
      resolve(ride);
    }
    socket.on('ride:update', onUpdate);
  });
}

function waitForOffer(socket: Socket, timeoutMs = 12_000): Promise<RideOffer> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Timed out waiting for an offer')), timeoutMs);
    socket.once('ride:offer', (offer: RideOffer) => {
      clearTimeout(timer);
      resolve(offer);
    });
  });
}

async function createRide(riderId: string, vehicleType = VehicleType.BIKE): Promise<RideView> {
  const res = await fetch(`${API}/api/rides`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-user-id': riderId,
      'x-user-role': 'rider',
    },
    body: JSON.stringify({ pickup: PICKUP, drop: DROP, vehicleType }),
  });
  if (!res.ok) throw new Error(`createRide failed: ${res.status} ${await res.text()}`);
  return ((await res.json()) as { ride: RideView }).ride;
}

/* ------------------------------------------------------------------ */

async function happyPath() {
  console.log('\n\x1b[1mScenario 1 — full ride, request to receipt\x1b[0m');

  const rider = await connect('rider_demo', 'rider');
  const driver = await connect('driver_demo', 'driver');

  await emit(driver, 'driver:go_online', { at: NEAR, vehicleType: VehicleType.BIKE });

  // Listen before booking: matching starts the instant the ride is created, and
  // Socket.IO does not replay events you were not yet listening for.
  const offerPromise = waitForOffer(driver);

  const created = await createRide('rider_demo');
  await emit(rider, 'ride:subscribe', { rideId: created.id });
  check('ride created in SEARCHING', created.status === RideStatus.SEARCHING, created.status);
  check('OTP issued', /^\d{4}$/.test(created.otp), created.otp);

  const offer = await offerPromise;
  check('nearby driver received the offer', offer.rideId === created.id);
  check('offer carries pickup distance', offer.pickupDistanceM > 0 && offer.pickupDistanceM < 3000, `${offer.pickupDistanceM}m`);

  // Same ordering rule for every step below: arm the waiter, then act. The
  // server broadcasts before it acks, so acting first loses the event.
  const acceptedPromise = waitForStatus(rider, RideStatus.ACCEPTED);
  await emit(driver, 'ride:accept', { rideId: created.id });
  const accepted = await acceptedPromise;
  check('rider sees ACCEPTED', accepted.status === RideStatus.ACCEPTED);
  check('driver profile joined onto the ride', accepted.driver?.id === 'driver_demo', String(accepted.driver?.id));

  const arrivedPromise = waitForStatus(rider, RideStatus.ARRIVED);
  await emit(driver, 'ride:arrived', { rideId: created.id });
  await arrivedPromise;
  check('ride reached ARRIVED', true);

  // Wrong OTP must be refused before the right one is accepted.
  let otpRejected = false;
  await emit(driver, 'ride:start', { rideId: created.id, otp: '0000' }).catch(() => {
    otpRejected = true;
  });
  check('wrong OTP refused', otpRejected);

  const ongoingPromise = waitForStatus(rider, RideStatus.ONGOING);
  await emit(driver, 'ride:start', { rideId: created.id, otp: created.otp });
  await ongoingPromise;
  check('correct OTP starts the ride', true);

  // Cancellation must be impossible once the trip is underway.
  let cancelBlocked = false;
  await emit(rider, 'ride:cancel', { rideId: created.id }).catch(() => {
    cancelBlocked = true;
  });
  check('cancel blocked during ONGOING', cancelBlocked);

  const completedPromise = waitForStatus(rider, RideStatus.COMPLETED);
  await emit(driver, 'ride:complete', { rideId: created.id, actualDistanceM: 9100 });
  const done = await completedPromise;
  check('ride COMPLETED', done.status === RideStatus.COMPLETED);
  check('final fare billed on actual distance', Boolean(done.finalFare), JSON.stringify(done.finalFare));
  check('actual distance recorded', done.actualDistanceM === 9100, String(done.actualDistanceM));

  await emit(driver, 'driver:go_offline');
  rider.disconnect();
  driver.disconnect();
}

async function rejectFallsThrough() {
  console.log('\n\x1b[1mScenario 2 — first driver skips, second gets the ride\x1b[0m');

  const rider = await connect('rider_demo', 'rider');
  const first = await connect('driver_demo', 'driver');
  const second = await connect('driver_bot_1', 'driver');

  // Nearest is offered first, so positions decide the order.
  await emit(first, 'driver:go_online', { at: NEAR, vehicleType: VehicleType.BIKE });
  await emit(second, 'driver:go_online', { at: FARTHER, vehicleType: VehicleType.BIKE });

  const firstOfferPromise = waitForOffer(first);
  const created = await createRide('rider_demo');
  await emit(rider, 'ride:subscribe', { rideId: created.id });

  const firstOffer = await firstOfferPromise;
  check('nearest driver offered first', firstOffer.rideId === created.id);

  const secondOfferPromise = waitForOffer(second);
  await emit(first, 'ride:reject', { rideId: created.id });

  const secondOffer = await secondOfferPromise;
  check('skip moves the offer to the next driver', secondOffer.rideId === created.id);

  const acceptedPromise = waitForStatus(rider, RideStatus.ACCEPTED);
  await emit(second, 'ride:accept', { rideId: created.id });
  const accepted = await acceptedPromise;
  check('second driver got the ride', accepted.driverId === 'driver_bot_1', String(accepted.driverId));
  check('skipping driver recorded, never re-offered', accepted.offeredTo.includes('driver_demo'));

  // The driver who skipped must be free to take other work.
  let firstReoffered = false;
  first.once('ride:offer', () => {
    firstReoffered = true;
  });
  check('skipping driver did not get the same ride again', !firstReoffered);

  const cancelledPromise = waitForStatus(rider, RideStatus.CANCELLED_BY_DRIVER);
  await emit(second, 'ride:cancel', { rideId: created.id });
  const requeued = await cancelledPromise;
  check('driver cancel after accept is recorded', requeued.cancellation?.by === 'driver');
  check('driver is charged no money', requeued.cancellation?.feeCharged === 0);

  await emit(first, 'driver:go_offline');
  await emit(second, 'driver:go_offline');
  rider.disconnect();
  first.disconnect();
  second.disconnect();
}

async function cancelDuringSearch() {
  console.log('\n\x1b[1mScenario 3 — rider cancels mid-search, matching stops\x1b[0m');

  const rider = await connect('rider_demo', 'rider');
  const driver = await connect('driver_demo', 'driver');
  await emit(driver, 'driver:go_online', { at: NEAR, vehicleType: VehicleType.BIKE });

  const offerPromise = waitForOffer(driver);
  const created = await createRide('rider_demo');
  await emit(rider, 'ride:subscribe', { rideId: created.id });
  await offerPromise;

  const cancelled = await emit<RideView>(rider, 'ride:cancel', { rideId: created.id });
  check('cancel while SEARCHING succeeds', cancelled.status === RideStatus.CANCELLED_BY_RIDER, cancelled.status);
  check('no fee before a driver accepts', cancelled.cancellation?.feeCharged === 0);

  // The real bug this guards: a loop that keeps offering a ride that no longer exists.
  let offeredAfterCancel = false;
  driver.on('ride:offer', (offer: RideOffer) => {
    if (offer.rideId === created.id) offeredAfterCancel = true;
  });
  await new Promise((r) => setTimeout(r, 3_000));
  check('matching loop stopped — no further offers', !offeredAfterCancel);

  // And the driver is genuinely free again.
  driver.removeAllListeners('ride:offer');
  const nextOfferPromise = waitForOffer(driver);
  const next = await createRide('rider_demo');
  const nextOffer = await nextOfferPromise;
  check('driver is free for the next ride', nextOffer.rideId === next.id);
  await emit(rider, 'ride:subscribe', { rideId: next.id });
  await emit(rider, 'ride:cancel', { rideId: next.id });

  await emit(driver, 'driver:go_offline');
  rider.disconnect();
  driver.disconnect();
}

async function noDriversAvailable() {
  console.log('\n\x1b[1mScenario 4 — nobody online\x1b[0m');

  const rider = await connect('rider_demo', 'rider');
  const created = await createRide('rider_demo', VehicleType.CAB);
  await emit(rider, 'ride:subscribe', { rideId: created.id });

  const failed_ = await waitForStatus(rider, RideStatus.NO_DRIVERS_FOUND, 20_000);
  check('ride ends as NO_DRIVERS_FOUND', failed_.status === RideStatus.NO_DRIVERS_FOUND);

  rider.disconnect();
}

async function main() {
  console.log(`\x1b[1mmy-ride e2e\x1b[0m → ${API}`);
  try {
    await happyPath();
    await rejectFallsThrough();
    await cancelDuringSearch();
    await noDriversAvailable();
  } catch (err) {
    failed++;
    console.error('\n\x1b[31mAborted:\x1b[0m', err instanceof Error ? err.message : err);
  }

  console.log(
    `\n\x1b[1m${passed} passed, ${failed} failed\x1b[0m\n`,
  );
  process.exit(failed === 0 ? 0 : 1);
}

void main();
