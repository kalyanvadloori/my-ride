import { create } from 'zustand';
import { isTerminal, type LatLng, type RideOffer, type RideView } from '@my-ride/shared';

import { emitAck, getSocket } from '@/lib/socket';

interface RideState {
  /** The ride currently on screen, for either role. */
  ride: RideView | null;
  /** Live driver position, relayed for whoever is watching this ride. */
  driverAt: LatLng | null;
  driverHeading: number;
  eta: { etaSeconds: number; distanceM: number } | null;
  /** How many drivers the matcher has tried, for the searching screen. */
  driversTried: number;

  /** Driver side: the offer currently ringing. */
  offer: RideOffer | null;

  setRide: (ride: RideView | null) => void;
  clearRide: () => void;
  setOffer: (offer: RideOffer | null) => void;
  subscribe: (rideId: string) => Promise<void>;
}

export const useRide = create<RideState>((set, get) => ({
  ride: null,
  driverAt: null,
  driverHeading: 0,
  eta: null,
  driversTried: 0,
  offer: null,

  setRide: (ride) => set({ ride }),

  clearRide: () =>
    set({ ride: null, driverAt: null, eta: null, driversTried: 0, driverHeading: 0 }),

  setOffer: (offer) => set({ offer }),

  subscribe: async (rideId) => {
    const ride = await emitAck<'ride:subscribe', RideView>('ride:subscribe', { rideId });
    set({ ride });
  },
}));

/**
 * Wires the socket to the store. Called once after sign-in — every screen then
 * just reads from the store, which is why no component owns a socket listener.
 */
export function attachRideListeners(): () => void {
  const socket = getSocket();

  const onUpdate = (ride: RideView) => {
    const current = useRide.getState().ride;
    // A stale update for a ride we've moved on from must not resurrect it.
    if (current && current.id !== ride.id && !isTerminal(current.status)) return;
    useRide.setState({ ride });

    // The offer card must disappear the moment the ride is no longer offerable.
    const offer = useRide.getState().offer;
    if (offer?.rideId === ride.id) useRide.setState({ offer: null });
  };

  const onDriverLocation = ({ at, heading }: { rideId: string; at: LatLng; heading: number }) => {
    useRide.setState({ driverAt: at, driverHeading: heading });
  };

  const onEta = ({ etaSeconds, distanceM }: { etaSeconds: number; distanceM: number }) => {
    useRide.setState({ eta: { etaSeconds, distanceM } });
  };

  const onProgress = ({ driversTried }: { driversTried: number }) => {
    useRide.setState({ driversTried });
  };

  const onOffer = (offer: RideOffer) => useRide.setState({ offer });

  const onRevoked = ({ rideId }: { rideId: string }) => {
    if (useRide.getState().offer?.rideId === rideId) useRide.setState({ offer: null });
  };

  socket.on('ride:update', onUpdate);
  socket.on('ride:driver_location', onDriverLocation);
  socket.on('ride:eta', onEta);
  socket.on('matching:progress', onProgress);
  socket.on('ride:offer', onOffer);
  socket.on('ride:offer_revoked', onRevoked);

  return () => {
    socket.off('ride:update', onUpdate);
    socket.off('ride:driver_location', onDriverLocation);
    socket.off('ride:eta', onEta);
    socket.off('matching:progress', onProgress);
    socket.off('ride:offer', onOffer);
    socket.off('ride:offer_revoked', onRevoked);
  };
}
