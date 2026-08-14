import { createTheme, alpha } from '@mui/material/styles';
import { blur, palette, radius, shadow } from './tokens';

export const theme = createTheme({
  palette: {
    mode: 'dark',
    background: { default: palette.bg, paper: palette.bgElevated },
    primary: { main: palette.primary, dark: palette.primaryDim, contrastText: '#101216' },
    secondary: { main: palette.live, contrastText: '#04211C' },
    error: { main: palette.danger },
    success: { main: palette.success },
    text: {
      primary: palette.textPrimary,
      secondary: palette.textSecondary,
      disabled: palette.textTertiary,
    },
    divider: palette.stroke,
  },

  shape: { borderRadius: radius.md },

  typography: {
    fontFamily: "'Plus Jakarta Sans Variable', system-ui, -apple-system, sans-serif",
    // Tight, confident headings; the UI is dense and mobile-first.
    h4: { fontWeight: 800, letterSpacing: '-0.03em', fontSize: '1.75rem' },
    h5: { fontWeight: 800, letterSpacing: '-0.025em', fontSize: '1.35rem' },
    h6: { fontWeight: 700, letterSpacing: '-0.02em', fontSize: '1.1rem' },
    subtitle1: { fontWeight: 600, letterSpacing: '-0.01em' },
    subtitle2: { fontWeight: 600, fontSize: '0.82rem', letterSpacing: '0.01em' },
    body2: { lineHeight: 1.5 },
    button: { fontWeight: 700, letterSpacing: '0.01em', textTransform: 'none' },
    overline: { fontWeight: 700, letterSpacing: '0.14em', fontSize: '0.68rem' },
  },

  components: {
    MuiCssBaseline: {
      styleOverrides: {
        ':root': { colorScheme: 'dark' },
        body: {
          background: palette.bg,
          // The app is a fixed viewport with a map behind it — never let it scroll.
          overscrollBehavior: 'none',
          WebkitFontSmoothing: 'antialiased',
        },
        '#root': { height: '100dvh', overflow: 'hidden' },
        // MapLibre ships light-theme controls; tone them into the dark UI.
        '.maplibregl-ctrl-attrib': {
          background: 'rgba(0,0,0,0.5) !important',
          borderRadius: 8,
          fontSize: 10,
        },
        '.maplibregl-ctrl-attrib a': { color: palette.textTertiary },
        '.maplibregl-canvas': { outline: 'none' },
      },
    },

    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: {
          borderRadius: radius.pill,
          paddingInline: 22,
          minHeight: 48,
          fontSize: '0.95rem',
          transition: 'transform 140ms ease, box-shadow 140ms ease, background 140ms ease',
          '&:active': { transform: 'scale(0.975)' },
        },
        containedPrimary: {
          boxShadow: shadow.glow,
          '&:hover': { background: palette.primary, boxShadow: shadow.glow },
        },
        outlined: {
          borderColor: palette.strokeStrong,
          '&:hover': { borderColor: palette.textSecondary, background: alpha('#fff', 0.04) },
        },
        sizeLarge: { minHeight: 56, fontSize: '1rem' },
      },
    },

    MuiIconButton: {
      styleOverrides: {
        root: {
          transition: 'transform 140ms ease, background 140ms ease',
          '&:active': { transform: 'scale(0.92)' },
        },
      },
    },

    MuiPaper: {
      styleOverrides: {
        root: { backgroundImage: 'none' },
      },
    },

    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          borderRadius: radius.md,
          background: alpha('#fff', 0.04),
          '& fieldset': { borderColor: palette.stroke },
          '&:hover fieldset': { borderColor: palette.strokeStrong },
          '&.Mui-focused fieldset': { borderColor: palette.primary, borderWidth: 1.5 },
        },
        input: { fontWeight: 500 },
      },
    },

    MuiChip: {
      styleOverrides: {
        root: { fontWeight: 600, borderRadius: radius.pill },
        outlined: { borderColor: palette.stroke },
      },
    },

    MuiDialog: {
      styleOverrides: {
        paper: {
          borderRadius: radius.xl,
          background: palette.glassStrong,
          backdropFilter: blur,
          border: `1px solid ${palette.stroke}`,
          backgroundImage: 'none',
        },
      },
    },

    MuiTooltip: {
      styleOverrides: {
        tooltip: { background: palette.glassStrong, backdropFilter: blur, fontWeight: 600 },
      },
    },

    MuiLinearProgress: {
      styleOverrides: {
        root: { borderRadius: radius.pill, height: 6, background: alpha('#fff', 0.08) },
        bar: { borderRadius: radius.pill },
      },
    },

    MuiAvatar: {
      styleOverrides: {
        root: { fontWeight: 700, border: `1px solid ${palette.stroke}` },
      },
    },
  },
});
