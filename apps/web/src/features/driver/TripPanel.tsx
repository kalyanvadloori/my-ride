import { useState } from 'react';
import { Avatar, Box, Button, Divider, IconButton, Stack, TextField, Typography } from '@mui/material';
import CallRoundedIcon from '@mui/icons-material/CallRounded';
import NavigationRoundedIcon from '@mui/icons-material/NavigationRounded';
import StarRoundedIcon from '@mui/icons-material/StarRounded';
import {
  RideStatus,
  formatDistance,
  formatDuration,
  formatFare,
  type RideView,
} from '@my-ride/shared';

import { TripPath } from '@/components/ui/primitives';
import { palette, radius } from '@/theme/tokens';

interface TripPanelProps {
  ride: RideView;
  /** Metres accumulated from the driver's own GPS trail since the trip started. */
  travelledM: number;
  eta: { etaSeconds: number; distanceM: number } | null;
  onArrived: () => Promise<void>;
  onStart: (otp: string) => Promise<void>;
  onComplete: () => Promise<void>;
  onCancel: () => void;
}

export function TripPanel({
  ride,
  travelledM,
  eta,
  onArrived,
  onStart,
  onComplete,
  onCancel,
}: TripPanelProps) {
  const [otp, setOtp] = useState('');
  const [busy, setBusy] = useState(false);
  const [otpError, setOtpError] = useState<string | null>(null);

  const rider = ride.rider;
  const target = ride.status === RideStatus.ONGOING ? ride.drop : ride.pickup;

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setOtpError(null);
    try {
      await fn();
    } catch (err) {
      setOtpError(err instanceof Error ? err.message : 'That did not work');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack spacing={2}>
      <Stack direction="row" alignItems="flex-start" justifyContent="space-between" spacing={2}>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="overline" sx={{ color: palette.primary }}>
            {ride.status === RideStatus.ONGOING ? 'Dropping off at' : 'Pick up from'}
          </Typography>
          <Typography variant="h6" noWrap>
            {target.label}
          </Typography>
        </Box>
        {eta && (
          <Stack alignItems="flex-end" sx={{ flexShrink: 0 }}>
            <Typography variant="h6" sx={{ color: palette.live }}>
              {formatDuration(eta.etaSeconds)}
            </Typography>
            <Typography variant="caption" sx={{ color: palette.textTertiary }}>
              {formatDistance(eta.distanceM)}
            </Typography>
          </Stack>
        )}
      </Stack>

      {rider && (
        <>
          <Stack direction="row" alignItems="center" spacing={1.75}>
            <Avatar sx={{ width: 44, height: 44, bgcolor: palette.liveSoft, color: palette.live }}>
              {rider.name.charAt(0)}
            </Avatar>
            <Stack sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="subtitle1" noWrap>
                {rider.name}
              </Typography>
              <Stack direction="row" alignItems="center" spacing={0.5}>
                <StarRoundedIcon sx={{ fontSize: 14, color: palette.primary }} />
                <Typography variant="caption" sx={{ color: palette.textSecondary }}>
                  {rider.rating.toFixed(1)}
                </Typography>
              </Stack>
            </Stack>
            <IconButton
              component="a"
              href={`tel:${rider.phone}`}
              sx={{ bgcolor: palette.liveSoft, color: palette.live, '&:hover': { bgcolor: palette.liveSoft } }}
            >
              <CallRoundedIcon fontSize="small" />
            </IconButton>
            <IconButton
              component="a"
              target="_blank"
              rel="noreferrer"
              // Hand navigation off to whatever maps app the driver already uses.
              href={`https://www.openstreetmap.org/directions?to=${target.lat},${target.lng}`}
              sx={{ bgcolor: palette.primarySoft, color: palette.primary, '&:hover': { bgcolor: palette.primarySoft } }}
            >
              <NavigationRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
          <Divider sx={{ borderColor: palette.stroke }} />
        </>
      )}

      <TripPath dense pickupLabel={ride.pickup.label} dropLabel={ride.drop.label} />

      <Stack direction="row" justifyContent="space-between" alignItems="center">
        <Typography variant="body2" sx={{ color: palette.textSecondary }}>
          {ride.status === RideStatus.ONGOING
            ? `Travelled ${formatDistance(travelledM)}`
            : 'You earn'}
        </Typography>
        <Typography variant="h6">{formatFare(ride.estimatedFare.total)}</Typography>
      </Stack>

      {ride.status === RideStatus.ACCEPTED && (
        <Stack spacing={1}>
          <Button size="large" variant="contained" fullWidth disabled={busy} onClick={() => run(onArrived)}>
            I&apos;ve reached the pickup
          </Button>
          <Button
            variant="text"
            fullWidth
            onClick={onCancel}
            sx={{ color: palette.textTertiary, minHeight: 40 }}
          >
            Cancel ride
          </Button>
        </Stack>
      )}

      {ride.status === RideStatus.ARRIVED && (
        <Stack spacing={1.5}>
          <Box>
            <Typography variant="body2" sx={{ color: palette.textSecondary, mb: 1 }}>
              Ask {rider?.name.split(' ')[0] ?? 'the rider'} for their 4-digit OTP
            </Typography>
            <TextField
              fullWidth
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="0000"
              error={Boolean(otpError)}
              helperText={otpError}
              inputProps={{
                inputMode: 'numeric',
                style: { fontSize: 30, fontWeight: 800, letterSpacing: '0.4em', textAlign: 'center' },
              }}
            />
          </Box>
          <Button
            size="large"
            variant="contained"
            fullWidth
            disabled={otp.length !== 4 || busy}
            onClick={() => run(() => onStart(otp))}
          >
            Start ride
          </Button>
          <Button
            variant="text"
            fullWidth
            onClick={onCancel}
            sx={{ color: palette.textTertiary, minHeight: 40 }}
          >
            Cancel ride
          </Button>
        </Stack>
      )}

      {ride.status === RideStatus.ONGOING && (
        <Button
          size="large"
          variant="contained"
          fullWidth
          disabled={busy}
          onClick={() => run(onComplete)}
          sx={{ background: palette.live, color: '#04211C', '&:hover': { background: palette.live } }}
        >
          Complete ride
        </Button>
      )}
    </Stack>
  );
}
