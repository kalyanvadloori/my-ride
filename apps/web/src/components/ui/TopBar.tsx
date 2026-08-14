import { Box, IconButton, Stack, Tooltip, Typography } from '@mui/material';
import LogoutRoundedIcon from '@mui/icons-material/LogoutRounded';
import MyLocationRoundedIcon from '@mui/icons-material/MyLocationRounded';
import type { ReactNode } from 'react';

import { useSession } from '@/store/session';
import { blur, palette, radius } from '@/theme/tokens';

interface TopBarProps {
  /** Rendered in the middle — a status pill on the driver screen, nothing on the rider's. */
  center?: ReactNode;
  onRecenter?: () => void;
}

export function TopBar({ center, onRecenter }: TopBarProps) {
  const { session, connected, signOut } = useSession();

  return (
    <Stack
      direction="row"
      alignItems="center"
      spacing={1}
      sx={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        zIndex: 20,
        px: 2,
        pt: `calc(14px + env(safe-area-inset-top))`,
        pb: 1,
        pointerEvents: 'none',
        '& > *': { pointerEvents: 'auto' },
      }}
    >
      <Stack
        direction="row"
        alignItems="center"
        spacing={1}
        sx={{
          px: 1.25,
          py: 0.75,
          borderRadius: `${radius.pill}px`,
          background: palette.glass,
          backdropFilter: blur,
          border: `1px solid ${palette.stroke}`,
        }}
      >
        <Box
          sx={{
            width: 24,
            height: 24,
            borderRadius: '7px',
            display: 'grid',
            placeItems: 'center',
            background: palette.primary,
          }}
        >
          <Typography sx={{ fontSize: 15, fontWeight: 900, color: '#101216', lineHeight: 1 }}>
            m
          </Typography>
        </Box>
        {/* Connection state belongs where the user already looks, not in a toast. */}
        <Box
          sx={{
            width: 7,
            height: 7,
            borderRadius: '50%',
            background: connected ? palette.success : palette.danger,
            transition: 'background 240ms ease',
          }}
        />
      </Stack>

      <Box sx={{ flex: 1, display: 'flex', justifyContent: 'center' }}>{center}</Box>

      {onRecenter && (
        <Tooltip title="Recenter">
          <IconButton
            onClick={onRecenter}
            sx={{
              background: palette.glass,
              backdropFilter: blur,
              border: `1px solid ${palette.stroke}`,
            }}
          >
            <MyLocationRoundedIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      )}

      <Tooltip title={`Sign out (${session?.name ?? ''})`}>
        <IconButton
          onClick={signOut}
          sx={{
            background: palette.glass,
            backdropFilter: blur,
            border: `1px solid ${palette.stroke}`,
          }}
        >
          <LogoutRoundedIcon fontSize="small" />
        </IconButton>
      </Tooltip>
    </Stack>
  );
}
