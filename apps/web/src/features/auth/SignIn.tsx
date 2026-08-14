import { useState } from 'react';
import {
  Box,
  Button,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import { motion } from 'framer-motion';
import { VehicleType, VEHICLE_LABEL } from '@my-ride/shared';

import { VEHICLE_ICON } from '@/components/map/markers';
import { api } from '@/lib/api';
import { useSession } from '@/store/session';
import { motion as motionTokens, palette, radius } from '@/theme/tokens';

/**
 * Dev sign-in. Firebase phone OTP slots in here later — everything downstream
 * only needs `{ userId, name, role }`, which is exactly what a verified token gives.
 */
export function SignIn() {
  const signIn = useSession((s) => s.signIn);

  const [role, setRole] = useState<'rider' | 'driver'>('rider');
  const [name, setName] = useState('');
  const [vehicleType, setVehicleType] = useState<VehicleType>(VehicleType.BIKE);
  const [vehicleNumber, setVehicleNumber] = useState('TS 09 EA 4521');
  const [busy, setBusy] = useState(false);

  const isDriver = role === 'driver';
  const displayName = name.trim() || (isDriver ? 'Demo Captain' : 'Demo Rider');

  const handleSubmit = async () => {
    setBusy(true);
    // Stable per-role ids keep the demo's two browser windows distinguishable.
    const userId = isDriver ? 'driver_demo' : 'rider_demo';
    const session = {
      userId,
      name: displayName,
      phone: isDriver ? '+91 90000 11111' : '+91 98765 43210',
      role,
      ...(isDriver ? { vehicleType, vehicleNumber } : {}),
    };

    signIn(session);
    try {
      await api.saveProfile(
        isDriver
          ? {
              name: displayName,
              phone: session.phone,
              rating: 4.8,
              vehicleType,
              vehicleNumber,
              vehicleModel: 'Honda Activa',
              totalRides: 1284,
            }
          : { name: displayName, phone: session.phone, rating: 4.9 },
      );
    } catch {
      // A profile write failing shouldn't block the demo — the session is already live.
    }
    setBusy(false);
  };

  return (
    <Box
      sx={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'flex-end',
        p: 3,
        pb: 5,
        background: `radial-gradient(120% 80% at 50% 0%, rgba(255,210,48,0.16) 0%, rgba(5,7,10,0) 55%), ${palette.bg}`,
      }}
    >
      <Box
        component={motion.div}
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={motionTokens.spring}
        sx={{ width: '100%', maxWidth: 440, mx: 'auto' }}
      >
        <Stack spacing={1} sx={{ mb: 4 }}>
          <Box
            sx={{
              width: 54,
              height: 54,
              borderRadius: `${radius.md}px`,
              display: 'grid',
              placeItems: 'center',
              background: palette.primary,
              mb: 1.5,
            }}
          >
            <Typography sx={{ fontSize: 28, fontWeight: 900, color: '#101216', lineHeight: 1 }}>
              m
            </Typography>
          </Box>
          <Typography variant="h4">Get moving.</Typography>
          <Typography variant="body2" sx={{ color: palette.textSecondary, maxWidth: 320 }}>
            Bikes, autos and cabs in seconds. Live tracking the whole way.
          </Typography>
        </Stack>

        <Stack spacing={2.5}>
          <ToggleButtonGroup
            exclusive
            fullWidth
            value={role}
            onChange={(_, next) => next && setRole(next)}
            sx={{
              p: 0.5,
              borderRadius: `${radius.pill}px`,
              background: 'rgba(255,255,255,0.04)',
              border: `1px solid ${palette.stroke}`,
              '& .MuiToggleButton-root': {
                border: 'none',
                borderRadius: `${radius.pill}px !important`,
                py: 1.1,
                fontWeight: 700,
                color: palette.textSecondary,
                '&.Mui-selected': {
                  background: palette.primary,
                  color: '#101216',
                  '&:hover': { background: palette.primary },
                },
              },
            }}
          >
            <ToggleButton value="rider">Book a ride</ToggleButton>
            <ToggleButton value="driver">Drive &amp; earn</ToggleButton>
          </ToggleButtonGroup>

          <TextField
            fullWidth
            label="Your name"
            placeholder={isDriver ? 'Demo Captain' : 'Demo Rider'}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />

          {isDriver && (
            <Stack
              spacing={2}
              component={motion.div}
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              transition={{ duration: 0.25, ease: motionTokens.ease }}
            >
              <Box>
                <Typography variant="subtitle2" sx={{ color: palette.textSecondary, mb: 1 }}>
                  What do you drive?
                </Typography>
                <Stack direction="row" spacing={1}>
                  {Object.values(VehicleType).map((type) => {
                    const Icon = VEHICLE_ICON[type];
                    const selected = vehicleType === type;
                    return (
                      <Box
                        key={type}
                        onClick={() => setVehicleType(type)}
                        sx={{
                          flex: 1,
                          py: 1.5,
                          borderRadius: `${radius.md}px`,
                          display: 'grid',
                          placeItems: 'center',
                          gap: 0.5,
                          cursor: 'pointer',
                          border: `1px solid ${selected ? palette.primary : palette.stroke}`,
                          background: selected ? palette.primarySoft : 'rgba(255,255,255,0.03)',
                          transition: 'all 160ms ease',
                        }}
                      >
                        <Icon
                          sx={{ color: selected ? palette.primary : palette.textSecondary }}
                        />
                        <Typography variant="caption" sx={{ fontWeight: 700 }}>
                          {VEHICLE_LABEL[type]}
                        </Typography>
                      </Box>
                    );
                  })}
                </Stack>
              </Box>

              <TextField
                fullWidth
                label="Vehicle number"
                value={vehicleNumber}
                onChange={(e) => setVehicleNumber(e.target.value.toUpperCase())}
              />
            </Stack>
          )}

          <Button
            size="large"
            variant="contained"
            fullWidth
            disabled={busy}
            onClick={handleSubmit}
            sx={{ mt: 1 }}
          >
            {isDriver ? 'Start driving' : 'Continue'}
          </Button>

          <Typography
            variant="caption"
            sx={{ color: palette.textTertiary, textAlign: 'center', px: 2 }}
          >
            Demo sign-in — no password, no OTP. Open a second window and pick the other
            role to see both sides of a ride.
          </Typography>
        </Stack>
      </Box>
    </Box>
  );
}
