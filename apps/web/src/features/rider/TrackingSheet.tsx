import { Avatar, Box, Button, Divider, IconButton, Stack, Typography } from '@mui/material';
import CallRoundedIcon from '@mui/icons-material/CallRounded';
import ShieldRoundedIcon from '@mui/icons-material/ShieldRounded';
import StarRoundedIcon from '@mui/icons-material/StarRounded';
import {
  RideStatus,
  STATUS_COPY,
  formatDuration,
  formatFare,
  type RideView,
} from '@my-ride/shared';

import { TripPath } from '@/components/ui/primitives';
import { palette, radius } from '@/theme/tokens';

interface TrackingSheetProps {
  ride: RideView;
  eta: { etaSeconds: number; distanceM: number } | null;
  onCancel: () => void;
}

export function TrackingSheet({ ride, eta, onCancel }: TrackingSheetProps) {
  const copy = STATUS_COPY[ride.status];
  const driver = ride.driver;
  const waiting = ride.status === RideStatus.ARRIVED;
  const onTrip = ride.status === RideStatus.ONGOING;

  return (
    <Stack spacing={2}>
      <Stack direction="row" alignItems="flex-start" justifyContent="space-between" spacing={2}>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="h6">{copy.title}</Typography>
          <Typography variant="body2" sx={{ color: palette.textSecondary }}>
            {copy.subtitle}
          </Typography>
        </Box>
        {eta && !waiting && (
          <Stack alignItems="flex-end" sx={{ flexShrink: 0 }}>
            <Typography variant="h5" sx={{ color: onTrip ? palette.live : palette.primary }}>
              {formatDuration(eta.etaSeconds)}
            </Typography>
            <Typography variant="caption" sx={{ color: palette.textTertiary }}>
              {onTrip ? 'to destination' : 'away'}
            </Typography>
          </Stack>
        )}
      </Stack>

      {/* OTP is the handshake between the two apps — big, unmissable, only while relevant. */}
      {(waiting || ride.status === RideStatus.ACCEPTED) && (
        <Stack
          direction="row"
          alignItems="center"
          spacing={2}
          sx={{
            px: 2,
            py: 1.75,
            borderRadius: `${radius.md}px`,
            background: waiting ? palette.primarySoft : 'rgba(255,255,255,0.04)',
            border: `1px solid ${waiting ? palette.primary : palette.stroke}`,
          }}
        >
          <ShieldRoundedIcon sx={{ color: waiting ? palette.primary : palette.textSecondary }} />
          <Stack sx={{ flex: 1 }}>
            <Typography variant="caption" sx={{ color: palette.textTertiary, fontWeight: 700 }}>
              START OTP
            </Typography>
            <Typography variant="caption" sx={{ color: palette.textSecondary }}>
              Share this with your captain
            </Typography>
          </Stack>
          <Typography sx={{ fontSize: 26, fontWeight: 800, letterSpacing: '0.22em', pl: 1 }}>
            {ride.otp}
          </Typography>
        </Stack>
      )}

      {driver && (
        <>
          <Stack direction="row" alignItems="center" spacing={1.75}>
            <Avatar sx={{ width: 48, height: 48, bgcolor: palette.primarySoft, color: palette.primary }}>
              {driver.name.charAt(0)}
            </Avatar>
            <Stack sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="subtitle1" noWrap>
                {driver.name}
              </Typography>
              <Stack direction="row" alignItems="center" spacing={0.5}>
                <StarRoundedIcon sx={{ fontSize: 14, color: palette.primary }} />
                <Typography variant="caption" sx={{ color: palette.textSecondary }}>
                  {driver.rating.toFixed(1)} · {driver.vehicleModel ?? 'Vehicle'}
                </Typography>
              </Stack>
            </Stack>
            <Stack alignItems="flex-end">
              <Typography variant="subtitle2" sx={{ letterSpacing: '0.06em' }}>
                {driver.vehicleNumber}
              </Typography>
            </Stack>
            <IconButton
              component="a"
              href={`tel:${driver.phone}`}
              sx={{
                bgcolor: palette.liveSoft,
                color: palette.live,
                '&:hover': { bgcolor: palette.liveSoft },
              }}
            >
              <CallRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
          <Divider sx={{ borderColor: palette.stroke }} />
        </>
      )}

      <TripPath dense pickupLabel={ride.pickup.label} dropLabel={ride.drop.label} />

      <Stack direction="row" alignItems="center" justifyContent="space-between">
        <Typography variant="body2" sx={{ color: palette.textSecondary }}>
          {onTrip ? 'Fare on arrival' : 'Estimated fare'}
        </Typography>
        <Typography variant="h6">{formatFare(ride.estimatedFare.total)}</Typography>
      </Stack>

      {/* Cancelling is blocked once the OTP is verified — the button goes away entirely. */}
      {!onTrip && (
        <Button
          variant="outlined"
          fullWidth
          onClick={onCancel}
          sx={{ color: palette.danger, borderColor: palette.dangerSoft }}
        >
          Cancel ride
        </Button>
      )}
    </Stack>
  );
}
