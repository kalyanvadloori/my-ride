import { Router, type Request, type Response, type NextFunction } from 'express';
import { z } from 'zod';
import {
  VehicleType,
  calculateFare,
  quoteCancellation,
  type Place,
} from '@my-ride/shared';

import { getStore } from '../store/index.js';
import * as rides from '../services/rideService.js';
import { getRoute, reverseGeocode, searchPlaces } from '../services/routing.js';
import { getEngine } from '../sockets/index.js';

export const api = Router();

const latLng = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });
const place = latLng.extend({ label: z.string().min(1), address: z.string().optional() });
const vehicle = z.nativeEnum(VehicleType);

/** Identity comes from the header in dev; swap for a verified Firebase token later. */
function currentUser(req: Request): { id: string; role: 'rider' | 'driver' } {
  const id = req.header('x-user-id');
  const role = req.header('x-user-role');
  if (!id || (role !== 'rider' && role !== 'driver')) {
    throw new rides.RideError('UNAUTHENTICATED', 'Missing x-user-id / x-user-role');
  }
  return { id, role };
}

api.get('/health', (_req, res) => {
  res.json({ ok: true, storage: getStore().driver, at: Date.now() });
});

/* ------------------------------- places ------------------------------- */

api.get(
  '/places/search',
  wrap(async (req, res) => {
    const q = String(req.query.q ?? '');
    const near =
      req.query.lat && req.query.lng
        ? { lat: Number(req.query.lat), lng: Number(req.query.lng) }
        : undefined;
    res.json({ results: await searchPlaces(q, near) });
  }),
);

api.get(
  '/places/reverse',
  wrap(async (req, res) => {
    const at = latLng.parse({ lat: Number(req.query.lat), lng: Number(req.query.lng) });
    res.json({ place: await reverseGeocode(at) });
  }),
);

/* -------------------------------- quote ------------------------------- */

const quoteBody = z.object({ pickup: place, drop: place });

/**
 * Fare preview for every vehicle type, so the picker can show all three prices
 * from one route lookup instead of three.
 */
api.post(
  '/rides/quote',
  wrap(async (req, res) => {
    const { pickup, drop } = quoteBody.parse(req.body);
    const route = await getRoute(pickup, drop);

    const options = Object.values(VehicleType).map((vehicleType) => ({
      vehicleType,
      fare: calculateFare(route.distanceM, route.durationS, vehicleType),
      // Bikes weave; cabs sit in the same traffic as everyone else.
      etaSeconds: Math.round(route.durationS * (vehicleType === VehicleType.BIKE ? 0.85 : 1)),
    }));

    res.json({ route, options });
  }),
);

/* -------------------------------- rides ------------------------------- */

const createBody = z.object({ pickup: place, drop: place, vehicleType: vehicle });

api.post(
  '/rides',
  wrap(async (req, res) => {
    const user = currentUser(req);
    const body = createBody.parse(req.body);

    const ride = await rides.createRide({
      riderId: user.id,
      pickup: body.pickup as Place,
      drop: body.drop as Place,
      vehicleType: body.vehicleType,
    });

    // Matching runs in the background — the rider gets their rideId immediately
    // and watches progress over the socket.
    getEngine().start(ride);

    res.status(201).json({ ride: await rides.toRideView(ride) });
  }),
);

api.get(
  '/rides/:rideId',
  wrap(async (req, res) => {
    const ride = await rides.getRideOrThrow(req.params.rideId!);
    res.json({ ride: await rides.toRideView(ride) });
  }),
);

/** What cancelling right now would cost — drives the confirm dialog's copy. */
api.get(
  '/rides/:rideId/cancellation-quote',
  wrap(async (req, res) => {
    const user = currentUser(req);
    const ride = await rides.getRideOrThrow(req.params.rideId!);
    res.json({ quote: quoteCancellation(ride, user.role, Date.now()) });
  }),
);

api.get(
  '/me/rides',
  wrap(async (req, res) => {
    const user = currentUser(req);
    const history = await getStore().listRidesForUser(user.id, user.role);
    res.json({ rides: await Promise.all(history.map(rides.toRideView)) });
  }),
);

/* ------------------------------ profiles ------------------------------ */

const riderProfile = z.object({
  id: z.string(),
  name: z.string(),
  phone: z.string(),
  photoUrl: z.string().optional(),
  rating: z.number().default(5),
});

const driverProfile = riderProfile.extend({
  vehicleType: vehicle,
  vehicleNumber: z.string(),
  vehicleModel: z.string().optional(),
  totalRides: z.number().default(0),
});

api.put(
  '/me/profile',
  wrap(async (req, res) => {
    const user = currentUser(req);
    const store = getStore();
    if (user.role === 'driver') {
      const profile = driverProfile.parse({ ...req.body, id: user.id });
      await store.upsertDriver(profile);
      res.json({ profile });
    } else {
      const profile = riderProfile.parse({ ...req.body, id: user.id });
      await store.upsertRider(profile);
      res.json({ profile });
    }
  }),
);

/* ------------------------------- plumbing ------------------------------ */

type Handler = (req: Request, res: Response) => Promise<void>;

function wrap(handler: Handler) {
  return (req: Request, res: Response, next: NextFunction) => {
    handler(req, res).catch(next);
  };
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof z.ZodError) {
    res.status(400).json({ code: 'INVALID_INPUT', message: 'Invalid request', issues: err.issues });
    return;
  }
  const code = (err as { code?: string }).code;
  const message = err instanceof Error ? err.message : 'Something went wrong';

  const status =
    code === 'NOT_FOUND' ? 404
    : code === 'UNAUTHENTICATED' ? 401
    : code === 'FORBIDDEN' ? 403
    : code === 'RIDE_TAKEN' || code === 'CANNOT_CANCEL' || code === 'BAD_OTP' || code === 'INVALID_TRANSITION' ? 409
    : 500;

  if (status === 500) console.error('[api]', err);
  res.status(status).json({ code: code ?? 'INTERNAL', message });
}
