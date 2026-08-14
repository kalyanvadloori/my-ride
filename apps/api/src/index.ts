import { createServer } from 'node:http';
import express from 'express';
import cors from 'cors';

import { config, isDev } from './config.js';
import { api, errorHandler } from './routes/index.js';
import { seed } from './seed.js';
import { setupSockets } from './sockets/index.js';
import { initStore } from './store/index.js';

/**
 * Dev serves the same app on a handful of equivalent origins — localhost, 127.0.0.1,
 * the IPv6 loopback, and the LAN IP you use to test on a phone. Vite happily binds to
 * whichever one, and a mismatch shows up in the browser as a bare "Failed to fetch",
 * so accept them all locally. Production stays on the explicit CORS_ORIGIN list.
 */
const LOCAL_ORIGIN =
  /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0|10\.[\d.]+|192\.168\.[\d.]+|172\.(1[6-9]|2\d|3[01])\.[\d.]+)(:\d+)?$/;

const corsOrigin: cors.CorsOptions['origin'] = (origin, callback) => {
  // No Origin header: curl, same-origin, or a native app — nothing to police.
  if (!origin) return callback(null, true);
  if (config.corsOrigin.includes(origin)) return callback(null, true);
  if (isDev && LOCAL_ORIGIN.test(origin)) return callback(null, true);
  callback(new Error(`Origin not allowed: ${origin}`));
};

async function main() {
  await initStore();
  await seed();

  const app = express();
  app.use(cors({ origin: corsOrigin, credentials: true }));
  app.use(express.json());
  app.use('/api', api);
  app.use(errorHandler);

  const httpServer = createServer(app);
  setupSockets(httpServer);

  httpServer.listen(config.port, () => {
    console.log(`  my-ride api  →  http://localhost:${config.port}`);
    console.log(`  storage      →  ${config.storageDriver}`);
    console.log(`  cors origin  →  ${config.corsOrigin.join(', ')}`);
  });
}

main().catch((err) => {
  console.error('Failed to start:', err);
  process.exit(1);
});
