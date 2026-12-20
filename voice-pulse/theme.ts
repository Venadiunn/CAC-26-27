export const colors = {
  // Brand foundation
  primary: '#0A3161', // Old Glory Blue
  primaryStrong: '#061D3B', // Dark navy
  primaryHover: '#174477', // Secondary navy
  secondary: '#B31942', // Old Glory Red
  secondaryStrong: '#86102F', // Dark red
  secondarySoft: '#FBEAF0', // Light red surface

  // Surfaces
  background: '#F7F8FA', // Off-white
  surface: '#FFFFFF',
  surfaceAlt: '#EAF1F8', // Light blue surface
  border: '#D9E0E8',
  borderStrong: '#C7D6E8', // Border for tinted blue surfaces

  // Content
  text: '#182433',
  textSoft: '#536273',
  muted: '#536273',
  subtle: '#64748B',
  onPrimary: '#FFFFFF',
  onSecondary: '#FFFFFF',

  // State colors
  focus: '#174477',
  accent: '#B31942',
  success: '#087443',
  successSoft: '#eaf7f0',
  warning: '#9a5700',
  danger: '#b42318',
  disabled: '#C4CFDC',
  onDisabled: '#5F7186',
};

export const spacing = {
  xs: 8,
  sm: 12,
  md: 16,
  lg: 20,
  xl: 24,
};

export const radii = {
  sm: 8,
  md: 12,
  lg: 16,
  pill: 999,
};

export const shadows = {
  card: {
    shadowColor: '#061D3B',
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
};

export const layout = {
  maxContentWidth: 820,
};

// Visual highlights are deliberately smaller than accessible touch targets.
export const controls = {
  touchTarget: 48,
  icon: 24,
  iconHighlight: 40,
  iconRadius: 20,
  buttonRadius: 12,
  navigationBreakpoint: 768,
};

export const typography = {
  body: { fontSize: 16, lineHeight: 24 },
  metadata: { fontSize: 13, lineHeight: 20 },
  section: { fontSize: 20, lineHeight: 28, fontWeight: '700' as const },
  title: { fontSize: 32, lineHeight: 40, fontWeight: '700' as const },
};

export const dashboard = {
  maxWidth: 1160,
  columnsAt: 960,
  gutter: 24,
  radius: 22,
  paper: '#F4F7FB',
  feature: '#0A3161',
  featureText: '#D4E6FF',
  selected: '#DCEBFF',
  icon: '#184F93',
  softAccent: '#FFE9ED',
  stroke: '#DFE6F0',
  heading: { fontSize: 30, lineHeight: 37, fontWeight: '800' as const, color: colors.primaryStrong },
  section: { fontSize: 19, lineHeight: 25, fontWeight: '700' as const, color: colors.primaryStrong },
  caption: { fontSize: 13, lineHeight: 18, color: colors.textSoft },
};
