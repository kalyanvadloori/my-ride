import { Box } from '@mui/material';
import { AnimatePresence, motion } from 'framer-motion';
import type { ReactNode } from 'react';

import { blur, motion as motionTokens, palette, radius, shadow } from '@/theme/tokens';

interface SheetProps {
  children: ReactNode;
  /** Changing this remounts the content, so each step animates in rather than snapping. */
  stepKey?: string;
  /** Hide the grab handle for sheets that aren't dismissible. */
  handle?: boolean;
}

/**
 * The bottom sheet every screen lives in. Glass over the map rather than an opaque
 * panel, so the route stays visible behind the controls.
 */
export function Sheet({ children, stepKey = 'default', handle = true }: SheetProps) {
  return (
    <Box
      sx={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 10,
        px: { xs: 0, sm: 2 },
        pb: { xs: 0, sm: 2 },
        display: 'flex',
        justifyContent: 'center',
        pointerEvents: 'none',
      }}
    >
      <Box
        component={motion.div}
        layout
        transition={motionTokens.spring}
        sx={{
          pointerEvents: 'auto',
          width: '100%',
          maxWidth: 460,
          background: palette.glassStrong,
          backdropFilter: blur,
          WebkitBackdropFilter: blur,
          border: `1px solid ${palette.stroke}`,
          borderBottom: { xs: 'none', sm: `1px solid ${palette.stroke}` },
          borderRadius: { xs: `${radius.xl}px ${radius.xl}px 0 0`, sm: `${radius.xl}px` },
          boxShadow: shadow.sheet,
          px: 2.5,
          pt: handle ? 1 : 2.5,
          // Respect the home-indicator area on iOS.
          pb: `calc(20px + env(safe-area-inset-bottom))`,
          overflow: 'hidden',
        }}
      >
        {handle && (
          <Box
            sx={{
              width: 38,
              height: 4,
              borderRadius: 999,
              background: palette.strokeStrong,
              mx: 'auto',
              mb: 1.75,
            }}
          />
        )}

        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={stepKey}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.22, ease: motionTokens.ease }}
          >
            {children}
          </motion.div>
        </AnimatePresence>
      </Box>
    </Box>
  );
}
