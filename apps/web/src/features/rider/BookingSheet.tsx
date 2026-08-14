import { Box, Button, CircularProgress, Skeleton, Stack, Typography } from '@mui/material';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import {
  VEHICLE_CAPACITY,
  VEHICLE_LABEL,
  formatDistance,
  formatDuration,
  formatFare,
} from '@my-ride/shared';

import { VEHICLE_ICON } from '@/components/map/markers';
import { TripPath } from '@/components/ui/primitives';
import type { RideOption } from '@/lib/api';
import { palette, radius } from '@/theme/tokens';
import { useBooking } from './useBooking';

/** Step 1: nothing chosen yet. One big affordance, nothing else. */
export function IdleSheet({ greeting }: { greeting: string }) {
  const openSearch = useBooking((s) => s.openSearch);

  return (
    <Stack spacing={2}>
      <Box>
        <Typography variant="h5">{greeting}</Typography>
        <Typography variant="body2" sx={{ color: palette.textSecondary }}>
          Where are you heading?
        </Typography>
      </Box>

      <Stack
        direction="row"
        alignItems="center"
        spacing={1.5}
        onClick={() => openSearch('drop')}
        sx={{
          px: 2,
          py: 1.85,
          borderRadius: `${radius.lg}px`,
          border: `1px solid ${palette.stroke}`,
          background: 'rgba(255,255,255,0.05)',
          cursor: 'pointer',
          transition: 'border-color 160ms ease, background 160ms ease',
          '&:hover': { borderColor: palette.strokeStrong, background: 'rgba(255,255,255,0.07)' },
        }}
      >
        <SearchRoundedIcon sx={{ color: palette.primary }} />
        <Typography sx={{ fontWeight: 600, color: palette.textSecondary }}>
          Search destination
        </Typography>
      </Stack>
    </Stack>
  );
}

interface VehiclePickerProps {
  onConfirm: () => void;
  booking: boolean;
}

/** Step 2: route priced, pick a vehicle. All three prices come from one route lookup. */
export function VehiclePicker({ onConfirm, booking }: VehiclePickerProps) {
  const { pickup, drop, route, options, vehicleType, setVehicleType, quoting, openSearch, error } =
    useBooking();

  const selected = options.find((o) => o.vehicleType === vehicleType);

  return (
    <Stack spacing={2}>
      <Stack
        direction="row"
        alignItems="center"
        spacing={1.5}
        onClick={() => openSearch('drop')}
        sx={{
          px: 1.75,
          py: 1.5,
          borderRadius: `${radius.md}px`,
          background: 'rgba(255,255,255,0.04)',
          border: `1px solid ${palette.stroke}`,
          cursor: 'pointer',
        }}
      >
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <TripPath
            dense
            pickupLabel={pickup?.label ?? 'Pickup'}
            dropLabel={drop?.label ?? 'Destination'}
            pickupAddress={pickup?.address}
            dropAddress={drop?.address}
          />
        </Box>
        <EditRoundedIcon sx={{ fontSize: 18, color: palette.textTertiary }} />
      </Stack>

      {route && !quoting && (
        <Typography variant="caption" sx={{ color: palette.textTertiary, px: 0.5 }}>
          {formatDistance(route.distanceM)} · about {formatDuration(route.durationS)}
        </Typography>
      )}

      <Stack spacing={1}>
        {quoting && options.length === 0
          ? [0, 1, 2].map((i) => (
              <Skeleton
                key={i}
                variant="rounded"
                height={68}
                sx={{ borderRadius: `${radius.md}px`, bgcolor: 'rgba(255,255,255,0.05)' }}
              />
            ))
          : options.map((option) => (
              <VehicleRow
                key={option.vehicleType}
                option={option}
                selected={option.vehicleType === vehicleType}
                onSelect={() => setVehicleType(option.vehicleType)}
              />
            ))}
      </Stack>

      {error && (
        <Typography variant="caption" sx={{ color: palette.danger }}>
          {error}
        </Typography>
      )}

      <Button
        size="large"
        variant="contained"
        fullWidth
        disabled={!selected || booking}
        onClick={onConfirm}
        startIcon={booking ? <CircularProgress size={18} thickness={5} color="inherit" /> : null}
      >
        {booking
          ? 'Requesting…'
          : selected
            ? `Book ${VEHICLE_LABEL[selected.vehicleType]} · ${formatFare(selected.fare.total)}`
            : 'Select a ride'}
      </Button>
    </Stack>
  );
}

function VehicleRow({
  option,
  selected,
  onSelect,
}: {
  option: RideOption;
  selected: boolean;
  onSelect: () => void;
}) {
  const Icon = VEHICLE_ICON[option.vehicleType];

  return (
    <Stack
      direction="row"
      alignItems="center"
      spacing={1.75}
      onClick={onSelect}
      sx={{
        px: 1.75,
        py: 1.5,
        borderRadius: `${radius.md}px`,
        cursor: 'pointer',
        border: `1px solid ${selected ? palette.primary : palette.stroke}`,
        background: selected ? palette.primarySoft : 'rgba(255,255,255,0.03)',
        transition: 'all 160ms ease',
      }}
    >
      <Box
        sx={{
          width: 44,
          height: 44,
          borderRadius: `${radius.sm}px`,
          display: 'grid',
          placeItems: 'center',
          background: selected ? palette.primary : 'rgba(255,255,255,0.06)',
        }}
      >
        <Icon sx={{ color: selected ? '#101216' : palette.textSecondary }} />
      </Box>

      <Stack sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant="subtitle1">{VEHICLE_LABEL[option.vehicleType]}</Typography>
        <Typography variant="caption" sx={{ color: palette.textTertiary }}>
          {VEHICLE_CAPACITY[option.vehicleType]} · {formatDuration(option.etaSeconds)} away
        </Typography>
      </Stack>

      <Typography variant="h6">{formatFare(option.fare.total)}</Typography>
    </Stack>
  );
}
