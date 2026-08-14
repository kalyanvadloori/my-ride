import { Box, Button, Divider, Stack, Typography } from '@mui/material';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import {
  RideStatus,
  STATUS_COPY,
  formatDistance,
  formatFare,
  type RideView,
} from '@my-ride/shared';

import { TripPath } from '@/components/ui/primitives';
import { palette, radius } from '@/theme/tokens';

interface FinishedSheetProps {
  ride: RideView;
  onDone: () => void;
}

export function FinishedSheet({ ride, onDone }: FinishedSheetProps) {
  const completed = ride.status === RideStatus.COMPLETED;
  const copy = STATUS_COPY[ride.status];
  const fare = ride.finalFare ?? ride.estimatedFare;
  const fee = ride.cancellation?.feeCharged ?? 0;

  return (
    <Stack spacing={2.5}>
      <Stack spacing={1.5} alignItems="center" sx={{ pt: 1 }}>
        <Box
          sx={{
            width: 56,
            height: 56,
            borderRadius: '50%',
            display: 'grid',
            placeItems: 'center',
            background: completed ? 'rgba(74, 222, 128, 0.14)' : palette.dangerSoft,
          }}
        >
          {completed ? (
            <CheckRoundedIcon sx={{ color: palette.success, fontSize: 30 }} />
          ) : (
            <CloseRoundedIcon sx={{ color: palette.danger, fontSize: 30 }} />
          )}
        </Box>
        <Stack spacing={0.25} alignItems="center">
          <Typography variant="h6">{copy.title}</Typography>
          <Typography variant="body2" sx={{ color: palette.textSecondary, textAlign: 'center' }}>
            {copy.subtitle}
          </Typography>
        </Stack>
      </Stack>

      {completed && (
        <Stack
          spacing={1.5}
          sx={{
            p: 2,
            borderRadius: `${radius.md}px`,
            background: 'rgba(255,255,255,0.04)',
            border: `1px solid ${palette.stroke}`,
          }}
        >
          <TripPath dense pickupLabel={ride.pickup.label} dropLabel={ride.drop.label} />
          <Divider sx={{ borderColor: palette.stroke }} />

          <Row label="Base fare" value={formatFare(fare.baseFare)} />
          <Row
            label={`Distance${ride.actualDistanceM ? ` · ${formatDistance(ride.actualDistanceM)}` : ''}`}
            value={formatFare(fare.distanceFare)}
          />
          <Row label="Time" value={formatFare(fare.timeFare)} />

          <Divider sx={{ borderColor: palette.stroke }} />
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Typography variant="subtitle1">Total paid</Typography>
            <Typography variant="h5" sx={{ color: palette.primary }}>
              {formatFare(fare.total)}
            </Typography>
          </Stack>
          <Typography variant="caption" sx={{ color: palette.textTertiary }}>
            Cash · billed on distance actually travelled
          </Typography>
        </Stack>
      )}

      {/* A cancellation fee is only ever mentioned when one was really charged. */}
      {!completed && fee > 0 && (
        <Stack
          direction="row"
          justifyContent="space-between"
          sx={{
            p: 2,
            borderRadius: `${radius.md}px`,
            background: palette.dangerSoft,
            border: `1px solid ${palette.dangerSoft}`,
          }}
        >
          <Typography variant="body2">Cancellation fee</Typography>
          <Typography variant="subtitle1" sx={{ color: palette.danger }}>
            {formatFare(fee)}
          </Typography>
        </Stack>
      )}

      <Button size="large" variant="contained" fullWidth onClick={onDone}>
        {completed ? 'Done' : 'Book another ride'}
      </Button>
    </Stack>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <Stack direction="row" justifyContent="space-between">
      <Typography variant="body2" sx={{ color: palette.textSecondary }}>
        {label}
      </Typography>
      <Typography variant="body2" sx={{ fontWeight: 600 }}>
        {value}
      </Typography>
    </Stack>
  );
}
