import { useEffect, useState } from 'react';
import { Box, Button, CircularProgress, IconButton, Stack, Typography } from '@mui/material';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import type { LatLng, Place } from '@my-ride/shared';

import { useMap } from '@/components/map/MapCanvas';
import { api } from '@/lib/api';
import { palette, radius } from '@/theme/tokens';

/**
 * Lives *inside* MapCanvas so it can read the live camera. The pin is fixed to the
 * centre of the viewport and the map moves under it — the same gesture every ride
 * app uses, and far easier to aim than tapping a small target.
 *
 * `unproject` of the geometric centre, not `getCenter()`: the map carries bottom
 * padding for the sheet, which would otherwise offset the camera centre from the
 * crosshair the user is actually looking at.
 */
export function PinCenterTracker({ onChange }: { onChange: (at: LatLng) => void }) {
  const map = useMap();

  useEffect(() => {
    if (!map) return;

    const read = () => {
      const { width, height } = map.getCanvas().getBoundingClientRect();
      const c = map.unproject([width / 2, height / 2]);
      onChange({ lat: c.lat, lng: c.lng });
    };

    // 'moveend', not 'move': the crosshair is CSS-fixed to the centre, so there is
    // nothing to redraw per frame — only the resolved address needs the final spot.
    read();
    map.on('moveend', read);
    return () => {
      map.off('moveend', read);
    };
  }, [map, onChange]);

  return null;
}

interface PinOverlayProps {
  field: 'pickup' | 'drop';
  at: LatLng | null;
  onCancel: () => void;
  onConfirm: (place: Place) => void;
}

/** Crosshair + confirm bar. Rendered above the map, outside MapCanvas. */
export function PinOverlay({ field, at, onCancel, onConfirm }: PinOverlayProps) {
  const [label, setLabel] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);
  const [saving, setSaving] = useState(false);

  const title = field === 'pickup' ? 'Set pickup point' : 'Set drop point';
  const accent = field === 'pickup' ? palette.live : palette.primary;

  /** Name the pin once the map settles — one lookup per pause, not per pixel. */
  useEffect(() => {
    if (!at) return;
    setResolving(true);
    let cancelled = false;
    const timer = setTimeout(() => {
      api
        .reverseGeocode(at)
        .then((place) => {
          if (!cancelled) setLabel(place.address ?? place.label);
        })
        .catch(() => {
          if (!cancelled) setLabel(null);
        })
        .finally(() => {
          if (!cancelled) setResolving(false);
        });
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [at]);

  const confirm = async () => {
    if (!at) return;
    setSaving(true);
    const place = await api
      .reverseGeocode(at)
      .catch(() => ({ ...at, label: 'Dropped pin' }) as Place);
    setSaving(false);
    onConfirm(place);
  };

  return (
    <>
      {/* Back control */}
      <Stack
        direction="row"
        alignItems="center"
        spacing={1}
        sx={{ position: 'absolute', top: 12, left: 12, zIndex: 32 }}
      >
        <IconButton
          onClick={onCancel}
          sx={{ background: palette.bg, '&:hover': { background: palette.bg } }}
        >
          <ArrowBackRoundedIcon />
        </IconButton>
        <Typography
          variant="subtitle1"
          sx={{ background: palette.bg, px: 1.5, py: 0.75, borderRadius: `${radius.md}px` }}
        >
          {title}
        </Typography>
      </Stack>

      {/* Crosshair: tip sits exactly on the viewport centre. */}
      <Box
        sx={{
          position: 'absolute',
          left: '50%',
          top: '50%',
          zIndex: 31,
          transform: 'translate(-50%, -100%)',
          pointerEvents: 'none',
          display: 'grid',
          justifyItems: 'center',
        }}
      >
        <Box
          sx={{
            width: 22,
            height: 22,
            borderRadius: '50%',
            border: `4px solid ${accent}`,
            background: palette.bg,
          }}
        />
        <Box sx={{ width: 2, height: 16, background: accent }} />
      </Box>
      <Box
        sx={{
          position: 'absolute',
          left: '50%',
          top: '50%',
          zIndex: 31,
          width: 8,
          height: 4,
          borderRadius: '50%',
          transform: 'translate(-50%, -50%)',
          background: 'rgba(0,0,0,0.45)',
          pointerEvents: 'none',
        }}
      />

      {/* Confirm bar */}
      <Stack
        spacing={1.5}
        sx={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          zIndex: 32,
          p: 2,
          pb: 3,
          background: palette.bg,
          borderTopLeftRadius: `${radius.lg}px`,
          borderTopRightRadius: `${radius.lg}px`,
          border: `1px solid ${palette.stroke}`,
        }}
      >
        <Typography variant="caption" sx={{ color: palette.textTertiary }}>
          Drag the map to move the pin
        </Typography>
        <Typography variant="body2" sx={{ fontWeight: 700, minHeight: 22 }} noWrap>
          {resolving ? 'Locating…' : (label ?? 'Dropped pin')}
        </Typography>
        <Button
          size="large"
          variant="contained"
          fullWidth
          disabled={!at || saving}
          onClick={confirm}
          startIcon={saving ? <CircularProgress size={18} thickness={5} color="inherit" /> : null}
        >
          {field === 'pickup' ? 'Confirm pickup' : 'Confirm drop'}
        </Button>
      </Stack>
    </>
  );
}
