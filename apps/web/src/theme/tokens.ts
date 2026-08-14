/**
 * Design tokens. Everything visual resolves back to this file — components never
 * hardcode a colour, so the whole app can be re-skinned from one place.
 */

export const palette = {
  /** Page ground. Deliberately near-black so the map reads as the hero. */
  bg: '#05070A',
  bgElevated: '#0B0F14',

  /** Signal yellow: the brand accent, used for the primary action and nothing else. */
  primary: '#FFD230',
  primaryDim: '#E0B41C',
  primarySoft: 'rgba(255, 210, 48, 0.14)',

  /** Live/in-progress states. Reads as "moving". */
  live: '#5EEAD4',
  liveSoft: 'rgba(94, 234, 212, 0.14)',

  danger: '#FF5A5F',
  dangerSoft: 'rgba(255, 90, 95, 0.14)',

  success: '#4ADE80',

  textPrimary: '#F4F6F8',
  textSecondary: 'rgba(244, 246, 248, 0.62)',
  textTertiary: 'rgba(244, 246, 248, 0.38)',

  /** Glass surfaces sit over the map, so they are translucent, not opaque. */
  glass: 'rgba(18, 22, 28, 0.72)',
  glassStrong: 'rgba(12, 15, 20, 0.88)',
  stroke: 'rgba(255, 255, 255, 0.08)',
  strokeStrong: 'rgba(255, 255, 255, 0.14)',
} as const;

export const radius = {
  sm: 12,
  md: 16,
  lg: 22,
  xl: 28,
  pill: 999,
} as const;

export const shadow = {
  sheet: '0 -8px 40px rgba(0, 0, 0, 0.55)',
  card: '0 8px 32px rgba(0, 0, 0, 0.42)',
  glow: `0 6px 28px rgba(255, 210, 48, 0.28)`,
  liveGlow: `0 6px 28px rgba(94, 234, 212, 0.24)`,
} as const;

/** One blur value everywhere — mixed blur radii are what make glass UIs look cheap. */
export const blur = 'saturate(160%) blur(22px)';

export const motion = {
  /** Springy but not bouncy. Used for sheets and cards entering. */
  spring: { type: 'spring', stiffness: 380, damping: 34, mass: 0.9 } as const,
  /** Snappier variant for small elements. */
  springFast: { type: 'spring', stiffness: 520, damping: 32 } as const,
  ease: [0.22, 1, 0.36, 1] as [number, number, number, number],
} as const;

export const glassSx = {
  background: palette.glass,
  backdropFilter: blur,
  WebkitBackdropFilter: blur,
  border: `1px solid ${palette.stroke}`,
} as const;
