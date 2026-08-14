import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  CircularProgress,
  IconButton,
  InputBase,
  Stack,
  Typography,
} from '@mui/material';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import MyLocationRoundedIcon from '@mui/icons-material/MyLocationRounded';
import NearMeRoundedIcon from '@mui/icons-material/NearMeRounded';
import PlaceRoundedIcon from '@mui/icons-material/PlaceRounded';
import PinDropRoundedIcon from '@mui/icons-material/PinDropRounded';
import CircleIcon from '@mui/icons-material/Circle';
import SquareRoundedIcon from '@mui/icons-material/SquareRounded';
import type { LatLng, Place } from '@my-ride/shared';

import { api } from '@/lib/api';
import { palette, radius } from '@/theme/tokens';
import { useBooking } from './useBooking';

interface PlaceSearchProps {
  currentAt: LatLng | null;
  onClose: () => void;
}

const DEBOUNCE_MS = 450;

/**
 * Full-screen place search. Nominatim asks for at most ~1 request/second, so the
 * input is debounced and short queries never leave the browser.
 */
export function PlaceSearch({ currentAt, onClose }: PlaceSearchProps) {
  const { pickup, drop, editing, openSearch, openPin, setPlace } = useBooking();

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Place[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const requestId = useRef(0);

  // Held in a ref, never a dependency: a GPS tick must not restart the debounce.
  const nearRef = useRef(currentAt);
  nearRef.current = currentAt;

  useEffect(() => {
    setQuery('');
    setResults([]);
    setFailed(false);
    inputRef.current?.focus();
  }, [editing]);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 3) {
      setResults([]);
      setLoading(false);
      setFailed(false);
      return;
    }

    setLoading(true);
    setFailed(false);
    const id = ++requestId.current;
    const timer = setTimeout(async () => {
      try {
        const found = await api.searchPlaces(trimmed, nearRef.current ?? undefined);
        // Drop responses that arrive after a newer keystroke's.
        if (id === requestId.current) setResults(found);
      } catch {
        if (id === requestId.current) {
          setResults([]);
          setFailed(true);
        }
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    }, DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [query]);

  const useCurrentLocation = async () => {
    if (!currentAt) return;
    setLoading(true);
    const place = await api.reverseGeocode(currentAt).catch(() => ({
      ...currentAt,
      label: 'Current location',
    }));
    setLoading(false);
    setPlace(editing, place);
  };

  const fields = useMemo(
    () => [
      { key: 'pickup' as const, icon: <CircleIcon sx={{ fontSize: 10, color: palette.live }} />, value: pickup, placeholder: 'Pickup location' },
      { key: 'drop' as const, icon: <SquareRoundedIcon sx={{ fontSize: 10, color: palette.primary }} />, value: drop, placeholder: 'Where to?' },
    ],
    [pickup, drop],
  );

  return (
    <Box
      sx={{
        position: 'absolute',
        inset: 0,
        zIndex: 30,
        display: 'flex',
        flexDirection: 'column',
        background: palette.bg,
      }}
    >
      <Stack sx={{ p: 2, pt: 3, pb: 1.5, gap: 1.5 }}>
        <Stack direction="row" alignItems="center" spacing={1}>
          <IconButton onClick={onClose} sx={{ ml: -1 }}>
            <ArrowBackRoundedIcon />
          </IconButton>
          <Typography variant="h6">Set your trip</Typography>
        </Stack>

        <Stack
          sx={{
            borderRadius: `${radius.lg}px`,
            border: `1px solid ${palette.stroke}`,
            background: 'rgba(255,255,255,0.03)',
            overflow: 'hidden',
          }}
        >
          {fields.map((field, index) => {
            const active = editing === field.key;
            return (
              <Stack
                key={field.key}
                direction="row"
                alignItems="center"
                spacing={1.5}
                onClick={() => openSearch(field.key)}
                sx={{
                  px: 2,
                  py: 1.75,
                  cursor: 'text',
                  borderTop: index ? `1px solid ${palette.stroke}` : 'none',
                  background: active ? 'rgba(255,255,255,0.04)' : 'transparent',
                  transition: 'background 160ms ease',
                }}
              >
                {field.icon}
                {active ? (
                  <InputBase
                    inputRef={inputRef}
                    autoFocus
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={field.placeholder}
                    sx={{ flex: 1, fontWeight: 600, fontSize: '0.95rem' }}
                  />
                ) : (
                  <Typography
                    variant="body2"
                    sx={{
                      flex: 1,
                      fontWeight: 600,
                      color: field.value ? palette.textPrimary : palette.textTertiary,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {field.value?.label ?? field.placeholder}
                  </Typography>
                )}
              </Stack>
            );
          })}
        </Stack>
      </Stack>

      <Box sx={{ flex: 1, overflowY: 'auto', px: 2, pb: 3 }}>
        {currentAt && (
          <ActionRow
            icon={<MyLocationRoundedIcon sx={{ color: palette.live, fontSize: 20 }} />}
            title="Use my current location"
            subtitle="Fastest way to set your pickup"
            onClick={useCurrentLocation}
          />
        )}

        <ActionRow
          icon={<PinDropRoundedIcon sx={{ color: palette.primary, fontSize: 20 }} />}
          title={editing === 'pickup' ? 'Set pickup on map' : 'Set drop on map'}
          subtitle="Drag a pin to the exact spot"
          onClick={() => openPin(editing)}
        />

        {loading && (
          <Stack alignItems="center" sx={{ py: 4 }}>
            <CircularProgress size={22} thickness={5} />
          </Stack>
        )}

        {!loading && failed && (
          <Typography
            variant="body2"
            sx={{ color: palette.danger, textAlign: 'center', py: 5 }}
          >
            Could not reach the search service. Check your connection and try again.
          </Typography>
        )}

        {!loading && !failed && query.trim().length >= 3 && results.length === 0 && (
          <Typography
            variant="body2"
            sx={{ color: palette.textTertiary, textAlign: 'center', py: 5 }}
          >
            Nothing found for “{query.trim()}”.
          </Typography>
        )}

        {!loading &&
          results.map((place) => (
            <ActionRow
              key={`${place.lat},${place.lng}`}
              icon={<PlaceRoundedIcon sx={{ color: palette.textSecondary, fontSize: 20 }} />}
              title={place.label}
              subtitle={place.address}
              onClick={() => setPlace(editing, place)}
            />
          ))}

        {!loading && !query && (
          <Typography variant="caption" sx={{ color: palette.textTertiary, px: 1.5 }}>
            Search any landmark, area or address. Results come from OpenStreetMap.
          </Typography>
        )}
      </Box>
    </Box>
  );
}

function ActionRow({
  icon,
  title,
  subtitle,
  onClick,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle?: string;
  onClick: () => void;
}) {
  return (
    <Stack
      direction="row"
      spacing={1.75}
      alignItems="center"
      onClick={onClick}
      sx={{
        px: 1.5,
        py: 1.5,
        borderRadius: `${radius.md}px`,
        cursor: 'pointer',
        transition: 'background 140ms ease',
        '&:hover': { background: 'rgba(255,255,255,0.04)' },
        '&:active': { background: 'rgba(255,255,255,0.07)' },
      }}
    >
      <Box
        sx={{
          width: 38,
          height: 38,
          flexShrink: 0,
          borderRadius: '50%',
          display: 'grid',
          placeItems: 'center',
          background: 'rgba(255,255,255,0.05)',
        }}
      >
        {icon}
      </Box>
      <Stack sx={{ minWidth: 0 }}>
        <Typography variant="body2" sx={{ fontWeight: 700 }} noWrap>
          {title}
        </Typography>
        {subtitle && (
          <Typography variant="caption" sx={{ color: palette.textTertiary }} noWrap>
            {subtitle}
          </Typography>
        )}
      </Stack>
      <Box sx={{ flex: 1 }} />
      <NearMeRoundedIcon sx={{ fontSize: 16, color: palette.textTertiary }} />
    </Stack>
  );
}
