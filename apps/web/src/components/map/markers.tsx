import { Box, Typography } from '@mui/material';
import TwoWheelerRoundedIcon from '@mui/icons-material/TwoWheelerRounded';
import ElectricRickshawRoundedIcon from '@mui/icons-material/ElectricRickshawRounded';
import LocalTaxiRoundedIcon from '@mui/icons-material/LocalTaxiRounded';
import { VehicleType } from '@my-ride/shared';

import { palette, shadow } from '@/theme/tokens';

export const VEHICLE_ICON = {
  [VehicleType.BIKE]: TwoWheelerRoundedIcon,
  [VehicleType.AUTO]: ElectricRickshawRoundedIcon,
  [VehicleType.CAB]: LocalTaxiRoundedIcon,
} as const;

/** The rider's own position: a blue puck with a breathing accuracy halo. */
export function UserPuck() {
  return (
    <Box sx={{ position: 'relative', width: 22, height: 22 }}>
      <Box
        sx={{
          position: 'absolute',
          inset: -13,
          borderRadius: '50%',
          background: 'rgba(94, 234, 212, 0.18)',
          animation: 'pulse 2.4s ease-out infinite',
          '@keyframes pulse': {
            '0%': { transform: 'scale(0.7)', opacity: 0.9 },
            '70%': { transform: 'scale(1.5)', opacity: 0 },
            '100%': { opacity: 0 },
          },
        }}
      />
      <Box
        sx={{
          width: 22,
          height: 22,
          borderRadius: '50%',
          background: palette.live,
          border: '3px solid rgba(5,7,10,0.9)',
          boxShadow: shadow.liveGlow,
        }}
      />
    </Box>
  );
}

interface EndpointPinProps {
  kind: 'pickup' | 'drop';
  label?: string;
}

/** Pickup is a filled dot, drop is a square — shape carries the meaning, not colour alone. */
export function EndpointPin({ kind, label }: EndpointPinProps) {
  const isPickup = kind === 'pickup';
  const color = isPickup ? palette.live : palette.primary;

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0.5 }}>
      {label && (
        <Typography
          variant="subtitle2"
          sx={{
            px: 1.25,
            py: 0.5,
            borderRadius: 999,
            background: 'rgba(5,7,10,0.82)',
            backdropFilter: 'blur(8px)',
            border: `1px solid ${palette.stroke}`,
            whiteSpace: 'nowrap',
            maxWidth: 180,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            fontSize: 11,
          }}
        >
          {label}
        </Typography>
      )}
      <Box
        sx={{
          width: 16,
          height: 16,
          borderRadius: isPickup ? '50%' : '4px',
          background: color,
          border: '3px solid rgba(5,7,10,0.9)',
          boxShadow: isPickup ? shadow.liveGlow : shadow.glow,
        }}
      />
    </Box>
  );
}

interface VehicleMarkerProps {
  vehicleType: VehicleType;
  /** Assigned driver gets the brand colour; idle nearby drivers stay muted. */
  active?: boolean;
}

export function VehicleMarker({ vehicleType, active = false }: VehicleMarkerProps) {
  const Icon = VEHICLE_ICON[vehicleType];

  return (
    <Box
      sx={{
        width: active ? 40 : 32,
        height: active ? 40 : 32,
        display: 'grid',
        placeItems: 'center',
        borderRadius: '50%',
        background: active ? palette.primary : 'rgba(20,24,30,0.92)',
        border: `2px solid ${active ? 'rgba(5,7,10,0.9)' : palette.strokeStrong}`,
        boxShadow: active ? shadow.glow : shadow.card,
        transition: 'width 200ms ease, height 200ms ease',
      }}
    >
      <Icon
        sx={{
          fontSize: active ? 22 : 18,
          color: active ? '#101216' : palette.textSecondary,
        }}
      />
    </Box>
  );
}
