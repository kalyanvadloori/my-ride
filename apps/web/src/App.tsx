import { useEffect } from 'react';
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { Box } from '@mui/material';

import { SignIn } from '@/features/auth/SignIn';
import { RiderApp } from '@/features/rider/RiderApp';
import { DriverApp } from '@/features/driver/DriverApp';
import { useSession } from '@/store/session';
import { attachRideListeners } from '@/store/ride';

export function App() {
  const session = useSession((s) => s.session);
  const navigate = useNavigate();

  // One place owns the socket listeners for the whole app; screens read the store.
  useEffect(() => {
    if (!session) return;
    return attachRideListeners();
  }, [session]);

  // Role lives in the socket handshake, so switching it has to land on the right shell.
  useEffect(() => {
    if (session) navigate(session.role === 'driver' ? '/driver' : '/rider', { replace: true });
  }, [session?.role, session?.userId]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Box sx={{ position: 'relative', height: '100dvh', overflow: 'hidden' }}>
      <Routes>
        <Route path="/" element={session ? <Navigate to="/rider" replace /> : <SignIn />} />
        <Route path="/rider" element={session ? <RiderApp /> : <Navigate to="/" replace />} />
        <Route path="/driver" element={session ? <DriverApp /> : <Navigate to="/" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Box>
  );
}
