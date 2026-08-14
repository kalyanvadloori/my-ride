import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { UserRole, VehicleType } from '@my-ride/shared';

import { setApiIdentity } from '@/lib/api';
import { connectSocket, disconnectSocket } from '@/lib/socket';

export interface Session {
  userId: string;
  name: string;
  phone: string;
  role: UserRole;
  /** Drivers only. */
  vehicleType?: VehicleType;
  vehicleNumber?: string;
}

interface SessionState {
  session: Session | null;
  connected: boolean;
  signIn: (session: Session) => void;
  signOut: () => void;
  setConnected: (connected: boolean) => void;
}

/**
 * Dev-grade session. Firebase Auth drops in here later: `signIn` would take the
 * result of a phone-OTP sign-in and the socket would carry the ID token instead
 * of a raw userId. Nothing downstream of this store would change.
 */
export const useSession = create<SessionState>()(
  persist(
    (set) => ({
      session: null,
      connected: false,

      signIn: (session) => {
        setApiIdentity({ id: session.userId, role: session.role });
        const socket = connectSocket(session.userId, session.role);
        socket.on('connect', () => set({ connected: true }));
        socket.on('disconnect', () => set({ connected: false }));
        set({ session });
      },

      signOut: () => {
        disconnectSocket();
        setApiIdentity(null);
        set({ session: null, connected: false });
      },

      setConnected: (connected) => set({ connected }),
    }),
    {
      name: 'my-ride.session',
      partialize: (state) => ({ session: state.session }),
      // A persisted session still needs its socket + api headers on reload.
      onRehydrateStorage: () => (state) => {
        if (state?.session) state.signIn(state.session);
      },
    },
  ),
);
