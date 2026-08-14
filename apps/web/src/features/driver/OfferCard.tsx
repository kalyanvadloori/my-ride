import { useEffect, useState } from 'react';
import { Box, Button, Stack, Typography } from '@mui/material';
import { motion } from 'framer-motion';
import {
  VEHICLE_LABEL,
  formatDistance,
  formatDuration,
  formatFare,
  type RideOffer,
} from '@my-ride/shared';

import { TripPath } from '@/components/ui/primitives';
import { blur, motion as motionTokens, palette, radius, shadow } from '@/theme/tokens';

interface OfferCardProps {
  offer: RideOffer;
  onAccept: () => Promise<void>;
  onReject: () => Promise<void>;
}

/**
 * The ringing offer. The countdown is derived from the server's `offeredAt` +
 * `expiresInMs` rather than a local timer started on render — otherwise a slow
 * socket makes the driver's clock disagree with the matcher's.
 */
export function OfferCard({ offer, onAccept, onReject }: OfferCardProps) {
  const [remaining, setRemaining] = useState(() => msLeft(offer));
  const [busy, setBusy] = useState<'accept' | 'reject' | null>(null);

  useEffect(() => {
    setRemaining(msLeft(offer));
    const timer = setInterval(() => setRemaining(msLeft(offer)), 100);
    return () => clearInterval(timer);
  }, [offer]);

  const progress = Math.max(0, Math.min(1, remaining / offer.expiresInMs));
  const seconds = Math.ceil(remaining / 1000);

  const act = async (which: 'accept' | 'reject', fn: () => Promise<void>) => {
    setBusy(which);
    try {
      await fn();
    } finally {
      setBusy(null);
    }
  };

  return (
    <Box
      component={motion.div}
      initial={{ y: 40, opacity: 0, scale: 0.96 }}
      animate={{ y: 0, opacity: 1, scale: 1 }}
      exit={{ y: 30, opacity: 0, scale: 0.97 }}
      transition={motionTokens.spring}
      sx={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 40,
        display: 'flex',
        justifyContent: 'center',
        px: { xs: 0, sm: 2 },
        pb: { xs: 0, sm: 2 },
      }}
    >
      <Stack
        spacing={2}
        sx={{
          width: '100%',
          maxWidth: 460,
          px: 2.5,
          pt: 2.5,
          pb: `calc(20px + env(safe-area-inset-bottom))`,
          background: palette.glassStrong,
          backdropFilter: blur,
          border: `1px solid ${palette.primary}`,
          borderRadius: { xs: `${radius.xl}px ${radius.xl}px 0 0`, sm: `${radius.xl}px` },
          boxShadow: shadow.glow,
        }}
      >
        <Stack direction="row" alignItems="center" spacing={2}>
          <CountdownRing progress={progress} seconds={seconds} />
          <Stack sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="overline" sx={{ color: palette.primary }}>
              New {VEHICLE_LABEL[offer.vehicleType].toLowerCase()} request
            </Typography>
            <Typography variant="h5">{formatFare(offer.fare)}</Typography>
            <Typography variant="caption" sx={{ color: palette.textSecondary }}>
              {formatDistance(offer.pickupDistanceM)} to pickup ·{' '}
              {formatDistance(offer.route.distanceM)} trip
            </Typography>
          </Stack>
        </Stack>

        <Box
          sx={{
            px: 1.75,
            py: 1.5,
            borderRadius: `${radius.md}px`,
            background: 'rgba(255,255,255,0.04)',
            border: `1px solid ${palette.stroke}`,
          }}
        >
          <TripPath pickupLabel={offer.pickup.label} dropLabel={offer.drop.label} />
        </Box>

        <Stack direction="row" spacing={1.5}>
          <Button
            fullWidth
            variant="outlined"
            disabled={busy !== null}
            onClick={() => act('reject', onReject)}
            sx={{ color: palette.textSecondary, flex: 1 }}
          >
            {busy === 'reject' ? 'Skipping…' : 'Skip'}
          </Button>
          <Button
            fullWidth
            variant="contained"
            disabled={busy !== null}
            onClick={() => act('accept', onAccept)}
            sx={{ flex: 2 }}
          >
            {busy === 'accept' ? 'Accepting…' : `Accept · ${formatDuration(offer.route.durationS)}`}
          </Button>
        </Stack>
      </Stack>
    </Box>
  );
}

function msLeft(offer: RideOffer): number {
  return Math.max(0, offer.offeredAt + offer.expiresInMs - Date.now());
}

function CountdownRing({ progress, seconds }: { progress: number; seconds: number }) {
  const size = 62;
  const stroke = 4;
  const r = (size - stroke) / 2;
  const circumference = 2 * Math.PI * r;
  const urgent = seconds <= 5;

  return (
    <Box sx={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={palette.stroke} strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={urgent ? palette.danger : palette.primary}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - progress)}
          style={{ transition: 'stroke-dashoffset 120ms linear, stroke 240ms ease' }}
        />
      </svg>
      <Box sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>
        <Typography variant="h6" sx={{ color: urgent ? palette.danger : palette.textPrimary }}>
          {seconds}
        </Typography>
      </Box>
    </Box>
  );
}
