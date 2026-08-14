import type { Server as HttpServer } from 'node:http';
import { Server, type Socket } from 'socket.io';
import {
  RideStatus,
  room,
  type Ack,
  type ClientToServerEvents,
  type Ride,
  type RideOffer,
  type ServerToClientEvents,
  type SocketData,
} from '@my-ride/shared';

import { config } from '../config.js';
import { MatchingEngine, type MatchNotifier } from '../services/matching.js';
import * as presence from '../services/presence.js';
import * as rides from '../services/rideService.js';
import { getEta } from '../services/routing.js';

type AppServer = Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;
type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;

let io: AppServer;
let engine: MatchingEngine;

export function getEngine(): MatchingEngine {
  if (!engine) throw new Error('Sockets used before setupSockets()');
  return engine;
}

export function setupSockets(httpServer: HttpServer): AppServer {
  io = new Server(httpServer, {
    cors: { origin: config.corsOrigin, credentials: true },
    // Riders on flaky mobile data drop constantly; give them room to come back.
    pingTimeout: 25_000,
  });

  const notifier: MatchNotifier = {
    offerToDriver(driverId, offer: RideOffer) {
      io.to(room.user(driverId)).emit('ride:offer', offer);
    },
    revokeOffer(driverId, rideId, reason) {
      io.to(room.user(driverId)).emit('ride:offer_revoked', { rideId, reason });
    },
    rideUpdated(ride) {
      void broadcastRide(ride);
    },
    matchingProgress(rideId, driversTried, searching) {
      io.to(room.ride(rideId)).emit('matching:progress', { rideId, driversTried, searching });
    },
  };
  engine = new MatchingEngine(notifier);

  /**
   * Dev auth: the client states who it is. Swap this for
   * `getAuth().verifyIdToken(token)` once Firebase Auth is wired up — every
   * handler below already reads identity from socket.data, so nothing else changes.
   */
  io.use((socket, next) => {
    const { userId, role } = socket.handshake.auth as { userId?: string; role?: string };
    if (!userId || (role !== 'rider' && role !== 'driver')) {
      return next(new Error('Missing userId/role in socket auth'));
    }
    socket.data.userId = userId;
    socket.data.role = role;
    next();
  });

  io.on('connection', (socket: AppSocket) => {
    const { userId, role } = socket.data;
    void socket.join(room.user(userId));

    socket.on('driver:go_online', async ({ at, vehicleType }, ack) => {
      await guard(ack, async () => {
        requireRole(socket, 'driver');
        await presence.goOnline(userId, at, vehicleType);
      });
    });

    socket.on('driver:go_offline', async (ack) => {
      await guard(ack, async () => {
        requireRole(socket, 'driver');
        await presence.goOffline(userId);
      });
    });

    // High-frequency, no ack: dropping one ping is fine, the next is 4s away.
    socket.on('driver:location', async ({ at, heading }) => {
      if (socket.data.role !== 'driver') return;
      const updated = await presence.updateLocation(userId, at, heading);
      if (!updated?.activeRideId) return;

      const rideId = updated.activeRideId;
      io.to(room.ride(rideId)).emit('ride:driver_location', { rideId, at, heading });

      // ETA is an OSRM call — recompute on a slow cadence, not on every ping.
      void maybeEmitEta(rideId, at);
    });

    socket.on('ride:subscribe', async ({ rideId }, ack) => {
      await guard(ack, async () => {
        const ride = await rides.getRideOrThrow(rideId);
        assertParticipant(ride, userId, role);
        await socket.join(room.ride(rideId));
        return rides.toRideView(ride);
      });
    });

    socket.on('ride:accept', async ({ rideId }, ack) => {
      await guard(ack, async () => {
        requireRole(socket, 'driver');
        const ride = await engine.handleAccept(rideId, userId);
        await presence.setActiveRide(userId, rideId);
        await socket.join(room.ride(rideId));
        return broadcastRide(ride);
      });
    });

    socket.on('ride:reject', async ({ rideId }, ack) => {
      await guard(ack, async () => {
        requireRole(socket, 'driver');
        // Deliberately not a status change — the ride stays SEARCHING and the
        // matcher simply moves to the next driver.
        engine.handleReject(rideId, userId);
      });
    });

    socket.on('ride:arrived', async ({ rideId }, ack) => {
      await guard(ack, async () => {
        requireRole(socket, 'driver');
        return broadcastRide(await rides.markArrived(rideId, userId));
      });
    });

    socket.on('ride:start', async ({ rideId, otp }, ack) => {
      await guard(ack, async () => {
        requireRole(socket, 'driver');
        return broadcastRide(await rides.startRide(rideId, userId, otp));
      });
    });

    socket.on('ride:complete', async ({ rideId, actualDistanceM }, ack) => {
      await guard(ack, async () => {
        requireRole(socket, 'driver');
        const ride = await rides.completeRide(rideId, userId, actualDistanceM);
        await presence.setActiveRide(userId, null);
        return broadcastRide(ride);
      });
    });

    socket.on('ride:cancel', async ({ rideId, reason }, ack) => {
      await guard(ack, async () => {
        const before = await rides.getRideOrThrow(rideId);
        assertParticipant(before, userId, role);

        const ride = await rides.cancelRide(rideId, role, userId, reason);

        if (before.status === RideStatus.SEARCHING) {
          // Stop the loop *now* — otherwise it keeps offering a dead ride.
          engine.stop(rideId, 'cancelled');
        }
        if (ride.driverId) await presence.setActiveRide(ride.driverId, null);

        return broadcastRide(ride);
      });
    });

    socket.on('disconnect', async () => {
      if (role === 'driver') {
        // Presence goes stale on its own after 30s, but marking it explicitly
        // means the matcher stops considering them immediately.
        await presence.goOffline(userId).catch(() => {});
      }
    });
  });

  return io;
}

/** Push the joined view to everyone watching this ride. */
async function broadcastRide(ride: Ride) {
  const view = await rides.toRideView(ride);
  io.to(room.ride(ride.id)).emit('ride:update', view);
  io.to(room.user(ride.riderId)).emit('ride:update', view);
  if (ride.driverId) io.to(room.user(ride.driverId)).emit('ride:update', view);
  return view;
}

const lastEtaAt = new Map<string, number>();
const ETA_INTERVAL_MS = 30_000;

async function maybeEmitEta(rideId: string, driverAt: { lat: number; lng: number }) {
  const last = lastEtaAt.get(rideId) ?? 0;
  if (Date.now() - last < ETA_INTERVAL_MS) return;
  lastEtaAt.set(rideId, Date.now());

  try {
    const ride = await rides.getRideOrThrow(rideId);
    // Before pickup the ETA is to the rider; after, it's to the destination.
    const target = ride.status === RideStatus.ONGOING ? ride.drop : ride.pickup;
    const { etaSeconds, distanceM } = await getEta(driverAt, target);
    io.to(room.ride(rideId)).emit('ride:eta', { rideId, etaSeconds, distanceM });
  } catch {
    // ETA is decoration — never let it break the ride.
  }
}

function requireRole(socket: AppSocket, role: 'rider' | 'driver'): void {
  if (socket.data.role !== role) {
    throw new rides.RideError('FORBIDDEN', `Only a ${role} can do that`);
  }
}

function assertParticipant(ride: Ride, userId: string, role: 'rider' | 'driver'): void {
  const isParticipant = role === 'rider' ? ride.riderId === userId : ride.driverId === userId;
  // A driver may subscribe to a ride they were offered but haven't accepted yet.
  if (!isParticipant && !(role === 'driver' && ride.offeredTo.includes(userId))) {
    throw new rides.RideError('FORBIDDEN', 'This is not your ride');
  }
}

/** Uniform ack shape: every handler returns data or a typed error, never throws at the client. */
async function guard<T>(ack: ((r: Ack<T>) => void) | undefined, fn: () => Promise<T> | T) {
  try {
    const data = (await fn()) as T;
    ack?.({ ok: true, data });
  } catch (err) {
    const code = (err as { code?: string }).code ?? 'INTERNAL';
    const message = err instanceof Error ? err.message : 'Something went wrong';
    if (code === 'INTERNAL') console.error('[socket]', err);
    ack?.({ ok: false, code, message });
  }
}
