import { useCallback, useEffect, useRef, useState } from 'react';
import { Box, Snackbar, Alert } from '@mui/material';
import { RideStatus, isTerminal } from '@my-ride/shared';

import { MapCanvas, useMap } from '@/components/map/MapCanvas';
import { MapMarker } from '@/components/map/MapMarker';
import { RouteLine } from '@/components/map/RouteLine';
import { EndpointPin, UserPuck, VehicleMarker } from '@/components/map/markers';
import { Sheet } from '@/components/ui/Sheet';
import { TopBar } from '@/components/ui/TopBar';
import { api } from '@/lib/api';
import { DEFAULT_CENTER, useGeolocation } from '@/lib/geolocation';
import { emitAck } from '@/lib/socket';
import { useRide } from '@/store/ride';
import { useSession } from '@/store/session';
import { palette } from '@/theme/tokens';

import { IdleSheet, VehiclePicker } from './BookingSheet';
import { CancelDialog } from './CancelDialog';
import { FinishedSheet } from './FinishedSheet';
import { PinCenterTracker, PinOverlay } from './PinOnMap';
import { PlaceSearch } from './PlaceSearch';
import { SearchingSheet } from './SearchingSheet';
import { TrackingSheet } from './TrackingSheet';
import { useBooking } from './useBooking';

function greetingFor(hour: number): string {
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function RiderApp() {
  const name = useSession((s) => s.session?.name ?? 'there');
  const { ride, driverAt, driverHeading, eta, driversTried, clearRide, subscribe } = useRide();
  const booking = useBooking();

  const geo = useGeolocation();
  const [booking_, setBooking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [pinAt, setPinAt] = useState<{ lat: number; lng: number } | null>(null);
  const pickupSeeded = useRef(false);

  /** Seed the pickup from the first GPS fix, so booking is one tap from cold start. */
  useEffect(() => {
    if (pickupSeeded.current || !geo.at || booking.pickup) return;
    pickupSeeded.current = true;
    api
      .reverseGeocode(geo.at)
      .then((place) => useBooking.setState({ pickup: place }))
      .catch(() => useBooking.setState({ pickup: { ...geo.at!, label: 'Current location' } }));
  }, [geo.at, booking.pickup]);

  /** Re-attach to an in-flight ride after a refresh. */
  useEffect(() => {
    if (ride && !isTerminal(ride.status)) void subscribe(ride.id).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleBook = async () => {
    if (!booking.pickup || !booking.drop || !booking.vehicleType) return;
    setBooking(true);
    try {
      const created = await api.createRide(booking.pickup, booking.drop, booking.vehicleType);
      useRide.setState({ ride: created, driversTried: 0 });
      await subscribe(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not request a ride');
    } finally {
      setBooking(false);
    }
  };

  const handleCancel = useCallback(async () => {
    if (!ride) return;
    try {
      await emitAck('ride:cancel', { rideId: ride.id });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not cancel');
    }
  }, [ride]);

  const handleDone = () => {
    clearRide();
    booking.reset();
  };

  const active = ride && !isTerminal(ride.status) ? ride : null;
  const finished = ride && isTerminal(ride.status) ? ride : null;
  const pinning = booking.step === 'pin' && !active && !finished;

  const sheet = (() => {
    if (finished) return { key: 'finished', node: <FinishedSheet ride={finished} onDone={handleDone} /> };
    if (active?.status === RideStatus.SEARCHING)
      return {
        key: 'searching',
        node: (
          <SearchingSheet ride={active} driversTried={driversTried} onCancel={() => setCancelOpen(true)} />
        ),
      };
    if (active)
      return {
        key: 'tracking',
        node: <TrackingSheet ride={active} eta={eta} onCancel={() => setCancelOpen(true)} />,
      };
    if (booking.step === 'choose')
      return { key: 'choose', node: <VehiclePicker onConfirm={handleBook} booking={booking_} /> };
    return { key: 'idle', node: <IdleSheet greeting={`${greetingFor(new Date().getHours())}, ${name}`} /> };
  })();

  // The route on screen is the live ride's when there is one, else the quote's.
  const polyline = active?.route.polyline ?? finished?.route.polyline ?? booking.route?.polyline ?? '';
  const pickup = active?.pickup ?? booking.pickup;
  const drop = active?.drop ?? booking.drop;

  return (
    <Box sx={{ position: 'relative', height: '100%', background: palette.bg }}>
      <MapCanvas center={geo.at ?? DEFAULT_CENTER} bottomPadding={pinning ? 200 : 340}>
        <Recenter at={geo.at} enabled={!polyline} />
        {pinning && <PinCenterTracker onChange={setPinAt} />}

        {polyline && !pinning && <RouteLine polyline={polyline} fit />}

        {geo.at && !driverAt && (
          <MapMarker at={geo.at} zIndex={3}>
            <UserPuck />
          </MapMarker>
        )}

        {/* The endpoint being pinned is hidden — the crosshair is standing in for it. */}
        {pickup && !(pinning && booking.editing === 'pickup') && (
          <MapMarker at={pickup} anchor="bottom" zIndex={4}>
            <EndpointPin kind="pickup" label={pickup.label} />
          </MapMarker>
        )}
        {drop && !(pinning && booking.editing === 'drop') && (
          <MapMarker at={drop} anchor="bottom" zIndex={4}>
            <EndpointPin kind="drop" label={drop.label} />
          </MapMarker>
        )}

        {/* The assigned captain, gliding between GPS pings rather than jumping. */}
        {driverAt && active?.driver && (
          <MapMarker at={driverAt} rotation={driverHeading} animate zIndex={6}>
            <VehicleMarker vehicleType={active.driver.vehicleType} active />
          </MapMarker>
        )}
      </MapCanvas>

      {!pinning && <TopBar />}

      {!pinning && <Sheet stepKey={sheet.key}>{sheet.node}</Sheet>}

      {booking.step === 'search' && !active && (
        <PlaceSearch currentAt={geo.at} onClose={() => booking.setStep(booking.drop ? 'choose' : 'idle')} />
      )}

      {pinning && (
        <PinOverlay
          field={booking.editing}
          at={pinAt}
          onCancel={() => booking.setStep('search')}
          onConfirm={(place) => booking.setPlace(booking.editing, place)}
        />
      )}

      <CancelDialog
        rideId={active?.id ?? null}
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        onConfirm={handleCancel}
      />

      <Snackbar
        open={Boolean(error ?? geo.error)}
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

/** Keeps the camera on the user until a route takes over the framing. */
function Recenter({ at, enabled }: { at: { lat: number; lng: number } | null; enabled: boolean }) {
  const map = useMap();
  const done = useRef(false);

  useEffect(() => {
    if (!map || !at || !enabled || done.current) return;
    done.current = true;
    map.easeTo({ center: [at.lng, at.lat], zoom: 15, duration: 800 });
  }, [map, at, enabled]);

  return null;
}
