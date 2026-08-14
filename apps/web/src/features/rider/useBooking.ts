import { create } from 'zustand';
import type { Place, RouteSummary, VehicleType } from '@my-ride/shared';

import { api, type RideOption } from '@/lib/api';

export type BookingStep = 'idle' | 'search' | 'pin' | 'choose';

interface BookingState {
  step: BookingStep;
  /** Which field the search screen is editing. */
  editing: 'pickup' | 'drop';

  pickup: Place | null;
  drop: Place | null;

  route: RouteSummary | null;
  options: RideOption[];
  vehicleType: VehicleType | null;

  quoting: boolean;
  error: string | null;

  setStep: (step: BookingStep) => void;
  openSearch: (field: 'pickup' | 'drop') => void;
  /** Drop a pin on the map for `field` instead of typing an address. */
  openPin: (field: 'pickup' | 'drop') => void;
  setPlace: (field: 'pickup' | 'drop', place: Place) => void;
  setVehicleType: (vehicleType: VehicleType) => void;
  quote: () => Promise<void>;
  reset: () => void;
}

export const useBooking = create<BookingState>((set, get) => ({
  step: 'idle',
  editing: 'drop',
  pickup: null,
  drop: null,
  route: null,
  options: [],
  vehicleType: null,
  quoting: false,
  error: null,

  setStep: (step) => set({ step }),

  openSearch: (editing) => set({ step: 'search', editing }),

  openPin: (editing) => set({ step: 'pin', editing }),

  setPlace: (field, place) => {
    set({ [field]: place } as Pick<BookingState, 'pickup' | 'drop'>);
    const { pickup, drop } = get();

    // Both ends known -> price it. Otherwise move the user to the missing field.
    if (pickup && drop) {
      set({ step: 'choose' });
      void get().quote();
    } else {
      set({ step: 'search', editing: pickup ? 'drop' : 'pickup' });
    }
  },

  setVehicleType: (vehicleType) => set({ vehicleType }),

  quote: async () => {
    const { pickup, drop } = get();
    if (!pickup || !drop) return;

    set({ quoting: true, error: null });
    try {
      const { route, options } = await api.quote(pickup, drop);
      set({
        route,
        options,
        quoting: false,
        // Preselect the cheapest so the CTA is always actionable.
        vehicleType: get().vehicleType ?? options[0]?.vehicleType ?? null,
      });
    } catch (err) {
      set({ quoting: false, error: err instanceof Error ? err.message : 'Could not price this trip' });
    }
  },

  reset: () =>
    set({
      step: 'idle',
      editing: 'drop',
      drop: null,
      route: null,
      options: [],
      vehicleType: null,
      error: null,
    }),
}));
