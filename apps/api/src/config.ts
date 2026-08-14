import 'dotenv/config';

function num(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export const config = {
  port: num(process.env.PORT, 4000),
  corsOrigin: (process.env.CORS_ORIGIN ?? 'http://localhost:5173').split(',').map((s) => s.trim()),

  storageDriver: (process.env.STORAGE_DRIVER ?? 'memory') as 'memory' | 'firebase',

  firebase: {
    serviceAccount: process.env.FIREBASE_SERVICE_ACCOUNT,
    databaseUrl: process.env.FIREBASE_DATABASE_URL,
  },

  osrmUrl: (process.env.OSRM_URL ?? 'https://router.project-osrm.org').replace(/\/$/, ''),
  nominatimUrl: (process.env.NOMINATIM_URL ?? 'https://nominatim.openstreetmap.org').replace(/\/$/, ''),

  matching: {
    offerTimeoutMs: num(process.env.OFFER_TIMEOUT_MS, 15_000),
    searchRadiusM: num(process.env.SEARCH_RADIUS_M, 3_000),
    searchDeadlineMs: num(process.env.SEARCH_DEADLINE_MS, 5 * 60 * 1000),
    /** Widen the radius and sweep again this many times before giving up. */
    maxRounds: 3,
    /** A presence ping older than this is treated as a dead driver. */
    presenceStaleMs: 30_000,
  },
} as const;

export const isDev = process.env.NODE_ENV !== 'production';
