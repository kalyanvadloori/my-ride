import { Box, Stack, Typography, type BoxProps } from '@mui/material';
import CircleIcon from '@mui/icons-material/Circle';
import SquareRoundedIcon from '@mui/icons-material/SquareRounded';
import type { ReactNode } from 'react';

import { blur, palette, radius } from '@/theme/tokens';

/** Translucent card used for anything floating over the map. */
export function GlassCard({ sx, ...props }: BoxProps) {
  return (
    <Box
      {...props}
      sx={{
        background: palette.glass,
        backdropFilter: blur,
        WebkitBackdropFilter: blur,
        border: `1px solid ${palette.stroke}`,
        borderRadius: `${radius.lg}px`,
        ...sx,
      }}
    />
  );
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <Typography variant="overline" sx={{ color: palette.textTertiary, display: 'block' }}>
      {children}
    </Typography>
  );
}

interface TripPathProps {
  pickupLabel: string;
  dropLabel: string;
  /** Full addresses, shown under each label when known. */
  pickupAddress?: string;
  dropAddress?: string;
  dense?: boolean;
}

/**
 * The pickup → drop pair, with the connecting rail. Used on the booking sheet, the
 * driver's offer card and the receipt, so it lives here rather than being redrawn.
 */
export function TripPath({
  pickupLabel,
  dropLabel,
  pickupAddress,
  dropAddress,
  dense = false,
}: TripPathProps) {
  return (
    <Stack direction="row" spacing={1.5} alignItems="stretch">
      <Stack alignItems="center" sx={{ pt: 0.65, pb: 0.65 }}>
        <CircleIcon sx={{ fontSize: 10, color: palette.live }} />
        <Box
          sx={{
            flex: 1,
            width: 2,
            my: 0.5,
            minHeight: dense ? 14 : 22,
            borderRadius: 1,
            background: `repeating-linear-gradient(180deg, ${palette.strokeStrong} 0 4px, transparent 4px 8px)`,
          }}
        />
        <SquareRoundedIcon sx={{ fontSize: 10, color: palette.primary }} />
      </Stack>

      <Stack spacing={dense ? 1 : 1.75} sx={{ flex: 1, minWidth: 0 }}>
        <Endpoint label={pickupLabel} address={pickupAddress} />
        <Endpoint label={dropLabel} address={dropAddress} />
      </Stack>
    </Stack>
  );
}

function Endpoint({ label, address }: { label: string; address?: string }) {
  // The label is often just the first line of the address — no point echoing it.
  const detail = address && address !== label ? address : undefined;

  return (
    <Stack sx={{ minWidth: 0 }}>
      <Truncated>{label}</Truncated>
      {detail && (
        <Typography
          variant="caption"
          sx={{
            color: palette.textTertiary,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {detail}
        </Typography>
      )}
    </Stack>
  );
}

function Truncated({ children }: { children: ReactNode }) {
  return (
    <Typography
      variant="body2"
      sx={{
        fontWeight: 600,
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
      }}
    >
      {children}
    </Typography>
  );
}

/** Small labelled stat, used in rows on the offer card and the receipt. */
export function Stat({ label, value, accent }: { label: string; value: ReactNode; accent?: string }) {
  return (
    <Stack spacing={0.25} sx={{ minWidth: 0 }}>
      <Typography variant="caption" sx={{ color: palette.textTertiary, fontWeight: 600 }}>
        {label}
      </Typography>
      <Typography variant="subtitle1" sx={{ color: accent ?? palette.textPrimary, fontWeight: 700 }}>
        {value}
      </Typography>
    </Stack>
  );
}
