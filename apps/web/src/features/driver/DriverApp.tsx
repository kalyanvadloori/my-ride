import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Box, Chip, Snackbar, Stack, Switch, Typography } from '@mui/material';
import { AnimatePresence } from 'framer-motion';
import {
  RideStatus,
  VehicleType,
  VEHICLE_LABEL,
  haversineM,
  isTerminal,
  type LatLng,
} from '@my-ride/shared';

import { MapCanvas, useMap } from '@/components/map/MapCanvas';
import { MapMarker } from '@/components/map/MapMarker';
import { RouteLine } from '@/components/map/RouteLine';
import { EndpointPin, VehicleMarker } from '@/components/map/markers';
import { Sheet } from '@/components/ui/Sheet';
import { TopBar } from '@/components/ui/TopBar';
import { DEFAULT_CENTER, useGeolocation } from '@/lib/geolocation';
import { emitAck, getSocket } from '@/lib/socket';
import { CancelDialog } from '@/features/rider/CancelDialog';
import { useRide } from '@/store/ride';
import { useSession } from '@/store/session';
import { blur, palette, radius } from '@/theme/tokens';

import { OfferCard } from './OfferCard';
import { TripPanel } from './TripPanel';

/** Matches the server's staleness window with room to spare. */
const PING_INTERVAL_MS = 4_000;

export function DriverApp() {
  const session = useSession((s) => s.session);
  const { ride, offer, eta, clearRide, setOffer } = useRide();

  const [online, setOnline] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [travelledM, setTravelledM] = useState(0);

  const geo = useGeolocation(online);
  const lastPingAt = useRef<LatLng | null>(null);

  const vehicleType = session?.vehicleType ?? VehicleType.BIKE;
  const active = ride && !isTerminal(ride.status) ? ride : null;
  const onTrip = active?.status === RideStatus.ONGOING;

  /** Presence: announce, then keep pinging. Stopping the pings is what "offline" means. */
  useEffect(() => {
    if (!online || !geo.at) return;

    emitAck('driver:go_online', { at: geo.at, vehicleType }).catch((err: Error) => {
      setError(err.message);
      setOnline(false);
    });

    const timer = setInterval(() => {
      const at = geo.at;
      // Raw emit, no ack: location is a stream, not a request.
      if (at) getSocket().emit('driver:location', { at, heading: geo.heading });
    }, PING_INTERVAL_MS);

    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online, Boolean(geo.at), vehicleType]);

  useEffect(() => {
    if (!online) {
      emitAck('driver:go_offline').catch(() => {});
      setOffer(null);
    }
  }, [online, setOffer]);

  /**
   * Accumulate real travelled distance from the GPS trail — the final fare bills
   * this, not the route estimate, so a detour is charged honestly.
   */
  useEffect(() => {
    if (!onTrip || !geo.at) {
      if (!onTrip) lastPingAt.current = null;
      return;
    }
    const previous = lastPingAt.current;
    lastPingAt.current = geo.at;
    if (!previous) return;

    const step = haversineM(previous, geo.at);
    // Under 5m is GPS jitter while stationary; adding it inflates every fare.
    if (step > 5) setTravelledM((total) => total + step);
  }, [geo.at, onTrip]);

  useEffect(() => {
    if (active?.status === RideStatus.ONGOING) return;
    if (!active) setTravelledM(0);
  }, [active?.status, Boolean(active)]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleAccept = useCallback(async () => {
    if (!offer) return;
    try {
      await emitAck('ride:accept', { rideId: offer.rideId });
      setOffer(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not accept');
      setOffer(null);
    }
  }, [offer, setOffer]);

  const handleReject = useCallback(async () => {
    if (!offer) return;
    // Fire-and-forget by design: the ride stays SEARCHING either way, and the
    // matcher moves on. Blocking the UI on this would only add latency.
    emitAck('ride:reject', { rideId: offer.rideId }).catch(() => {});
    setOffer(null);
  }, [offer, setOffer]);

  const handleCancel = async () => {
    if (!active) return;
    await emitAck('ride:cancel', { rideId: active.id }).catch((err: Error) => setError(err.message));
  };

  const sheet = (() => {
    if (active)
      return {
        key: `trip-${active.status}`,
        node: (
          <TripPanel
            ride={active}
            travelledM={travelledM}
            eta={eta}
            onArrived={() => emitAck('ride:arrived', { rideId: active.id })}
            onStart={(otp) => emitAck('ride:start', { rideId: active.id, otp })}
            onComplete={async () => {
              await emitAck('ride:complete', { rideId: active.id, actualDistanceM: travelledM });
            }}
            onCancel={() => setCancelOpen(true)}
          />
        ),
      };

    return {
      key: online ? 'online' : 'offline',
      node: (
        <IdlePanel
          online={online}
          onToggle={setOnline}
          vehicleLabel={VEHICLE_LABEL[vehicleType]}
          locating={online && geo.loading}
        />
      ),
    };
  })();

  const finished = ride && isTerminal(ride.status) ? ride : null;
  useEffect(() => {
    if (!finished) return;
    // Clear the completed/cancelled ride after a beat so the driver sees the outcome.
    const timer = setTimeout(clearRide, 3_500);
    return () => clearTimeout(timer);
  }, [finished, clearRide]);

  return (
    <Box sx={{ position: 'relative', height: '100%', background: palette.bg }}>
      <MapCanvas center={geo.at ?? DEFAULT_CENTER} bottomPadding={320}>
        <FollowDriver at={geo.at} enabled={!active} />

        {active && <RouteLine polyline={active.route.polyline} fit />}

        {active && (
          <>
            <MapMarker at={active.pickup} anchor="bottom" zIndex={4}>
              <EndpointPin kind="pickup" label={active.pickup.label} />
            </MapMarker>
            <MapMarker at={active.drop} anchor="bottom" zIndex={4}>
              <EndpointPin kind="drop" label={active.drop.label} />
            </MapMarker>
          </>
        )}

        {geo.at && (
          <MapMarker at={geo.at} rotation={geo.heading} animate zIndex={6}>
            <VehicleMarker vehicleType={vehicleType} active={online} />
          </MapMarker>
        )}
      </MapCanvas>

      <TopBar
        center={
          <Chip
            size="small"
            label={online ? (active ? 'On a trip' : 'Online') : 'Offline'}
            sx={{
              background: palette.glass,
              backdropFilter: blur,
              border: `1px solid ${online ? palette.live : palette.stroke}`,
              color: online ? palette.live : palette.textSecondary,
            }}
          />
        }
      />

      <Sheet stepKey={sheet.key}>{sheet.node}</Sheet>

      {/* The offer sits above the sheet — it must never be something you scroll to find. */}
      <AnimatePresence>
        {offer && !active && (
          <OfferCard key={offer.rideId} offer={offer} onAccept={handleAccept} onReject={handleReject} />
        )}
      </AnimatePresence>

      <CancelDialog
        rideId={active?.id ?? null}
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        onConfirm={handleCancel}
      />

      <Snackbar
        open={Boolean(error ?? (online ? geo.error : null))}
        autoHideDuration={5000}
        onClose={() => setError(null)}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
        sx={{ mt: 7 }}
      >
        <Alert severity="warning" variant="filled" onClose={() => setError(null)}>
          {error ?? geo.error}
        </Alert>
      </Snackbar>
    </Box>
  );
}

function IdlePanel({
  online,
  onToggle,
  vehicleLabel,
  locating,
}: {
  online: boolean;
  onToggle: (next: boolean) => void;
  vehicleLabel: string;
  locating: boolean;
}) {
  return (
    <Stack spacing={2.5}>
      <Stack direction="row" alignItems="center" spacing={2}>
        <Stack sx={{ flex: 1 }}>
          <Typography variant="h6">{online ? "You're online" : "You're offline"}</Typography>
          <Typography variant="body2" sx={{ color: palette.textSecondary }}>
            {locating
              ? 'Getting your location…'
              : online
                ? `Waiting for ${vehicleLabel.toLowerCase()} requests nearby`
                : 'Go online to start receiving requests'}
          </Typography>
        </Stack>
        <Switch
          checked={online}
          onChange={(e) => onToggle(e.target.checked)}
          sx={{
            '& .MuiSwitch-thumb': { boxShadow: 'none' },
            '& .Mui-checked + .MuiSwitch-track': { background: `${palette.live} !important`, opacity: 1 },
          }}
        />
      </Stack>

      <Stack direction="row" spacing={1.5}>
        {[
          { label: "Today's rides", value: '0' },
          { label: 'Earnings', value: '₹0' },
          { label: 'Rating', value: '4.8' },
        ].map((stat) => (
          <Box
            key={stat.label}
            sx={{
              flex: 1,
              px: 1.5,
              py: 1.5,
              borderRadius: `${radius.md}px`,
              background: 'rgba(255,255,255,0.04)',
              border: `1px solid ${palette.stroke}`,
            }}
          >
            <Typography variant="h6">{stat.value}</Typography>
            <Typography variant="caption" sx={{ color: palette.textTertiary }}>
              {stat.label}
            </Typography>
          </Box>
        ))}
      </Stack>
    </Stack>
  );
}

/** Keeps the camera on the driver while they're idle; the route takes over on a trip. */
function FollowDriver({ at, enabled }: { at: LatLng | null; enabled: boolean }) {
  const map = useMap();

  useEffect(() => {
    if (!map || !at || !enabled) return;
    map.easeTo({ center: [at.lng, at.lat], duration: 700 });
  }, [map, at?.lat, at?.lng, enabled]); // eslint-disable-line react-hooks/exhaustive-deps

  return null;
}
