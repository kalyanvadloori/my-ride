# my-ride

A Rapido-style ride-hailing app — live location, live tracking, book / accept / reject / cancel —
built entirely on free services. No Google Maps key, no billing account, no card on file.

React + TypeScript + MUI · Node + Express + Socket.IO · MapLibre + OpenStreetMap · Firebase (optional)

---

## Run it

```bash
npm install
npm run build:shared     # the API imports the built package

# terminal 1
npm run dev:api          # http://localhost:4000

# terminal 2
npm run dev:web          # http://localhost:5173
```

Storage defaults to `memory`, so there is nothing to configure — the API boots with demo
profiles already seeded.

### See a whole ride without a second device

```bash
npm run simulate -w @my-ride/api
```

Three bot captains go online near Hyderabad, accept requests, drive to the pickup, read the
OTP, follow the real OSRM route and complete the trip — emitting the same GPS events a real
phone would.

```bash
# somewhere else in the world, and slower
npm run simulate -w @my-ride/api -- --lat 12.9716 --lng 77.5946 --speed 4
```

`--speed` fast-forwards the clock (default `6`). `--speed 1` is true-to-life pacing, which
means a 9 km trip really does take 17 minutes.

### Both sides for real

Open `http://localhost:5173` in two windows. Sign in as **Book a ride** in one and
**Drive & earn** in the other, toggle the captain online, then book. Chrome DevTools →
Sensors → Location lets you fake the two positions.

---

## Verify it

```bash
npm test                 # 15 unit tests — transition guards + cancellation policy
npm run e2e -w @my-ride/api   # 25 checks over real sockets (API must be running)
```

The e2e suite drives four scenarios end to end: a full ride from request to receipt, a driver
skipping so the next one gets it, a rider cancelling mid-search, and nobody being online.

---

## What costs nothing, and why

| Need | What we use | Free? |
|---|---|---|
| Map tiles | MapLibre GL + CARTO basemap | Yes — no key, no card |
| Search / geocoding | Nominatim (OSM) | Yes — ~1 req/sec, so search is debounced |
| Routing, ETA, polyline | OSRM demo server | Yes — cached 5 min, falls back to straight-line |
| Realtime | Socket.IO on your own server | Yes |
| Auth / DB | Firebase Spark | Yes, within quota |
| Push | FCM | Yes, unlimited |

Two deliberate avoidances:

- **Google Maps** needs a billing card and its credit does not survive a live-tracking app.
- **Cloud Functions** now require the paid Blaze plan, so all backend logic lives in Express.

### Real limits of the free tier

- Realtime Database on Spark caps at **100 simultaneous connections** — roughly 50 concurrent
  rides. That is the actual ceiling, not the storage quota.
- Firestore: 50k reads / 20k writes per day.
- Render's free tier sleeps after 15 minutes idle, which drops live sockets.

---

## Architecture

```
packages/shared     the contract — ride model, state machine, fares, geo, socket events
apps/api            Express + Socket.IO + the matching engine
apps/web            one React app, rider and captain modes
```

`packages/shared` is imported by both sides, so a mismatch between what the captain app sends
and what the rider app expects is a compile error rather than a 2am bug.

### Two databases, on purpose

Firestore holds ride documents and profiles. Live driver positions go to the **Realtime
Database** instead: a captain pinging every 4s is ~1200 writes/hour, which burns Firestore's
daily write quota with a handful of drivers, while RTDB bills by bandwidth and shrugs it off.
Riders subscribe to `/drivers_live/{driverId}` directly from the browser, so the tracking
stream never touches the server.

### The state machine

Every screen in both apps is a function of `ride.status`. One file owns transitions
([`stateMachine.ts`](packages/shared/src/stateMachine.ts)) and it has no Firebase, socket or
HTTP dependency, so it is unit-testable on its own.

```
SEARCHING ──accept──> ACCEPTED ──arrive──> ARRIVED ──otp──> ONGOING ──> COMPLETED
    │                     │                    │
    │                     └────── driver cancel / rider cancel ──────┐
    ├── rider cancel ─────────────────────────────────────────────> CANCELLED_BY_*
    └── loop exhausted ───────────────────────────> NO_DRIVERS_FOUND / EXPIRED
```

Cancellation is not one thing:

| When | Rider cancels | Captain cancels |
|---|---|---|
| `SEARCHING` | Free, and the matching loop is aborted | n/a |
| `ACCEPTED` | Free for 2 min, then ₹20 | Free, ride returns to the pool |
| `ARRIVED` | ₹30 no-show fee | Free, counted against them |
| `ONGOING` | Blocked — the trip ends, it does not vanish | Blocked |

Fees are re-quoted on the server at cancel time; the client's copy of the grace-window clock
never decides what gets charged.

### Rejection is not a status change

A captain skipping an offer leaves the ride in `SEARCHING`. Their id is appended to
`offeredTo[]` so they are never asked twice, and the matcher moves to the next candidate.
Timeout and explicit skip are handled identically.

### Matching

Offers go out **one at a time, nearest first**, 15s each — not broadcast. Broadcasting is
simpler but produces the accept race and a miserable captain experience where four people tap
and three lose.

```
geohash prefix scan (~3km)  →  haversine sort  →  drop stale pings (>30s)
  →  offer, wait 15s  →  accepted? done : next captain
  →  radius exhausted? widen to 6km, then 9km  →  NO_DRIVERS_FOUND
```

The loop runs under an `AbortController`. That is what makes a mid-search cancel actually stop
it — without it the loop keeps offering a ride that no longer exists, which is the single most
common bug in this flow and is covered by scenario 3 of the e2e suite.

Accepts are resolved inside a Firestore transaction (or, in memory mode, by Node's single
thread), so two captains tapping at the same instant produce one winner and one clean
"ride taken".

---

## Switching to Firebase

Memory mode exists so you can build without credentials. When you want persistence:

1. Create a Firebase project, enable **Firestore** and **Realtime Database**.
2. Download a service account key into `apps/api/serviceAccount.json` (gitignored).
3. `cp apps/api/.env.example apps/api/.env` and set:

```env
STORAGE_DRIVER=firebase
FIREBASE_SERVICE_ACCOUNT=./serviceAccount.json
FIREBASE_DATABASE_URL=https://<project-id>-default-rtdb.firebaseio.com
```

Nothing else changes — both drivers implement the same [`Store`](apps/api/src/store/types.ts)
interface.

---

## Known gaps

Honest list of what is not done, in the order I would do it:

- **Auth is dev-grade.** The client states who it is via a header and socket handshake. Real
  Firebase phone-OTP drops into `SignIn` and the socket middleware; every handler already
  reads identity from `socket.data`, so nothing downstream changes.
- **`GET /rides/:id` returns the OTP to anyone.** Fine for the simulator, wrong for
  production — strip `otp` from the captain's view of a ride.
- **Payments are mock.** Cancellation fees are real logic against a fake wallet.
- **No ratings UI**, though the fields exist on the ride document.
- **The web bundle is 1.7 MB** (505 KB gzipped), most of it MapLibre. Worth a dynamic import
  before it goes anywhere near a real phone on 3G.
