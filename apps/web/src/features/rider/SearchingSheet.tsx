import { Box, Button, Stack, Typography } from '@mui/material';
import { motion } from 'framer-motion';
import { VEHICLE_LABEL, type RideView } from '@my-ride/shared';

import { VEHICLE_ICON } from '@/components/map/markers';
import { palette } from '@/theme/tokens';

interface SearchingSheetProps {
  ride: RideView;
  driversTried: number;
  onCancel: () => void;
}

/**
 * The wait. Shows real progress from the matcher rather than a fake spinner —
 * "asked 3 captains" is far less anxious than an indeterminate loop.
 */
export function SearchingSheet({ ride, driversTried, onCancel }: SearchingSheetProps) {
  const Icon = VEHICLE_ICON[ride.vehicleType];

  return (
    <Stack spacing={2.5} alignItems="center" sx={{ py: 1 }}>
      <Box sx={{ position: 'relative', width: 92, height: 92, display: 'grid', placeItems: 'center' }}>
        {[0, 1, 2].map((i) => (
          <Box
            key={i}
            component={motion.div}
            initial={{ scale: 0.55, opacity: 0.55 }}
            animate={{ scale: 1.6, opacity: 0 }}
            transition={{ duration: 2.4, repeat: Infinity, delay: i * 0.8, ease: 'easeOut' }}
            sx={{
              position: 'absolute',
              width: 92,
              height: 92,
              borderRadius: '50%',
              border: `1.5px solid ${palette.primary}`,
            }}
          />
        ))}
        <Box
          sx={{
            width: 58,
            height: 58,
            borderRadius: '50%',
            display: 'grid',
            placeItems: 'center',
            background: palette.primarySoft,
            border: `1px solid ${palette.primary}`,
          }}
        >
          <Icon sx={{ color: palette.primary, fontSize: 28 }} />
        </Box>
      </Box>

      <Stack spacing={0.5} alignItems="center">
        <Typography variant="h6">Finding your {VEHICLE_LABEL[ride.vehicleType].toLowerCase()}</Typography>
        <Typography variant="body2" sx={{ color: palette.textSecondary, textAlign: 'center' }}>
          {driversTried > 0
            ? `Reached out to ${driversTried} captain${driversTried > 1 ? 's' : ''} nearby`
            : 'Looking for captains near your pickup'}
        </Typography>
      </Stack>

      <Button variant="outlined" fullWidth onClick={onCancel} sx={{ color: palette.textSecondary }}>
        Cancel request
      </Button>
    </Stack>
  );
}
