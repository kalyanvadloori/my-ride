/**
 * Bot captains. Run this next to the API and the rider app has someone to match
 * with — you can demo the whole flow in one browser window instead of two.
 *
 *   npm run simulate                       (defaults: 3 bots around Hitech City)
 *   npm run simulate -- --lat 12.97 --lng 77.59 --bots 5
 *
 * Bots accept after a short think, drive to the pickup, start the ride and drive
 * to the destination, emitting GPS the whole way — the same events a real phone
 * would send.
 */

import { io, type Socket } from 'socket.io-client';
import {
  VehicleType,
  bearing,
  decodePolyline,
  haversineM,
  lerpLatLng,
  type Ack,
  type LatLng,
  type RideOffer,
  type RideView,
} from '@my-ride/shared';

const API = process.env.API_URL ?? 'http://localhost:4000';

function arg(name: string, fallback: number): number {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) return fallback;
  const value = Number(process.argv[index + 1]);
  return Number.isFinite(value) ? value : fallback;
}

const CENTER: LatLng = { lat: arg('lat', 17.4483), lng: arg('lng', 78.3915) };
const BOT_COUNT = Math.min(3, Math.max(1, arg('bots', 3)));
/** How far bots scatter around the centre, in metres. */
const SCATTER_M = 1_500;
/** 30 km/h ≈ honest city traffic. */
const REAL_SPEED_MPS = 8.3;
/**
 * Watching a 9km trip in real time takes 17 minutes, which is not a demo. The
 * multiplier fast-forwards the clock; `--speed 1` gives true-to-life pacing.
 */
const SPEED_MPS = REAL_SPEED_MPS * arg('speed', 6);
const TICK_MS = 1_000;

/** Only these three exist in the seed, and each has a fixed vehicle class. */
const BOTS = [
  { id: 'driver_bot_1', name: 'Suresh', vehicleType: VehicleType.BIKE },
  { id: 'driver_bot_2', name: 'Imran', vehicleType: VehicleType.AUTO },
  { id: 'driver_bot_3', name: 'Vikram', vehicleType: VehicleType.CAB },
] as const;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function scatter(center: LatLng, metres: number): LatLng {
  const angle = Math.random() * Math.PI * 2;
  const distance = Math.random() * metres;
  return {
    lat: center.lat + (distance * Math.cos(angle)) / 111_320,
    lng: center.lng + (distance * Math.sin(angle)) / (111_320 * Math.cos((center.lat * Math.PI) / 180)),
  };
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

class BotDriver {
  private socket!: Socket;
  private at: LatLng;
  private heading = 0;
  private busy = false;
  private travelledM = 0;

  constructor(private profile: (typeof BOTS)[number]) {
    this.at = scatter(CENTER, SCATTER_M);
  }

  private log(message: string) {
    console.log(`  \x1b[36m${this.profile.name}\x1b[0m (${this.profile.vehicleType}) ${message}`);
  }

  async start() {
    this.socket = io(API, {
      auth: { userId: this.profile.id, role: 'driver' },
      transports: ['websocket'],
    });
    await new Promise((resolve) => this.socket.once('connect', resolve));

    await emit(this.socket, 'driver:go_online', {
      at: this.at,
      vehicleType: this.profile.vehicleType,
    });
    this.log('is online');

    // Keep presence fresh even when idle — the matcher ignores stale pings.
    setInterval(() => this.ping(), TICK_MS * 4);

    this.socket.on('ride:offer', (offer: RideOffer) => void this.handleOffer(offer));
  }

  private ping() {
    this.socket.emit('driver:location', { at: this.at, heading: this.heading });
  }

  private async handleOffer(offer: RideOffer) {
    // One ride at a time; a busy bot lets the matcher move to someone else.
    if (this.busy) return;
    this.busy = true;

    try {
      await sleep(1_500 + Math.random() * 2_500);
      const ride = await emit<RideView>(this.socket, 'ride:accept', { rideId: offer.rideId });
      this.log(`accepted ${offer.pickup.label} → ${offer.drop.label}`);
      await this.runTrip(ride);
    } catch (err) {
      this.log(`\x1b[33mskipped: ${err instanceof Error ? err.message : err}\x1b[0m`);
    } finally {
      this.busy = false;
      this.travelledM = 0;
    }
  }

  private async runTrip(ride: RideView) {
    // Leg 1 — to the pickup. No route geometry for this leg, so fly straight.
    await this.driveAlong([this.at, ride.pickup]);
    await emit(this.socket, 'ride:arrived', { rideId: ride.id });
    this.log('reached the pickup');
    await sleep(2_500);

    /*
     * The bot has to read the rider's OTP to start. It can, because the ride
     * endpoint returns the whole document — fine for a dev simulator, but a real
     * deployment should strip `otp` from the driver's view of a ride.
     */
    const fresh = await fetch(`${API}/api/rides/${ride.id}`).then(
      (r) => r.json() as Promise<{ ride: RideView }>,
    );
    await emit(this.socket, 'ride:start', { rideId: ride.id, otp: fresh.ride.otp });
    this.log('started the trip');

    // Leg 2 — follow the real OSRM geometry so the map traces actual roads.
    const path = ride.route.polyline ? decodePolyline(ride.route.polyline, 6) : [ride.pickup, ride.drop];
    await this.driveAlong(path);

    await emit(this.socket, 'ride:complete', {
      rideId: ride.id,
      actualDistanceM: Math.round(this.travelledM),
    });
    this.log(`completed · ${(this.travelledM / 1000).toFixed(1)} km`);
  }

  /**
   * Walk a polyline at a constant speed, emitting one position per tick.
   *
   * Stepping by distance rather than per-segment matters: an OSRM route has
   * hundreds of ~10m segments, so "one tick per segment" would pin the trip to
   * the number of points in the geometry and ignore the speed entirely.
   */
  private async driveAlong(path: LatLng[]) {
    const stepM = SPEED_MPS * (TICK_MS / 1000);
    let untilNextPing = stepM;

    for (let i = 1; i < path.length; i++) {
      const from = path[i - 1]!;
      const to = path[i]!;
      const segmentM = haversineM(from, to);
      if (segmentM < 0.5) continue;

      this.heading = bearing(from, to);
      let remaining = segmentM;

      while (remaining >= untilNextPing) {
        remaining -= untilNextPing;
        const next = lerpLatLng(from, to, (segmentM - remaining) / segmentM);
        this.travelledM += haversineM(this.at, next);
        this.at = next;
        this.ping();
        await sleep(TICK_MS);
        untilNextPing = stepM;
      }
      // Carry the unspent distance into the next segment.
      untilNextPing -= remaining;
    }

    // Always land exactly on the endpoint, whatever the step size worked out to.
    const end = path[path.length - 1];
    if (end) {
      this.travelledM += haversineM(this.at, end);
      this.at = end;
      this.ping();
    }
  }
}

async function main() {
  console.log(
    `\x1b[1mmy-ride simulator\x1b[0m → ${API}\n  ${BOT_COUNT} captain(s) around ${CENTER.lat.toFixed(4)}, ${CENTER.lng.toFixed(4)}\n`,
  );

  for (const profile of BOTS.slice(0, BOT_COUNT)) {
    const bot = new BotDriver(profile);
    await bot.start();
  }

  console.log('\n  Book a ride in the app — one of them will pick it up.\n');
}

void main().catch((err) => {
  console.error('Simulator failed:', err);
  process.exit(1);
});
