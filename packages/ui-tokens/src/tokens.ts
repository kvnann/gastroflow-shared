/** Light-theme design tokens shared by the web dashboard and the mobile app. */
export const tokens = {
  color: {
    bg: '#FFFFFF',
    surface: '#F8F9FB',
    border: '#E4E7EC',
    borderStrong: '#667085',
    text: '#101828',
    textMuted: '#475467',
    primary: '#000F47',
    primaryText: '#FFFFFF',
    danger: '#B42318',
    warning: '#B54708',
    success: '#067647',
    openShift: '#F2F4F7',
    ownShift: '#2E4A9E',
    ownShiftText: '#FFFFFF',
  },
  space: { 0: 0, 1: 4, 2: 8, 3: 12, 4: 16, 5: 24, 6: 32, 7: 48, 8: 64 },
  radius: { sm: 4, md: 8, lg: 12, button: 12, card: 20 },
  font: {
    family: 'Inter, system-ui, sans-serif',
    size: { xs: 12, sm: 14, md: 16, lg: 20, xl: 24 },
    weight: { regular: 400, medium: 500, semibold: 600 },
  },
  /**
   * Page background: a gradient from the brand navy into the base, a navy glow behind the
   * header, and the text colour used on the navy.
   */
  page: {
    base: '#F8F9FB',
    gradientTop: '#000F47',
    glow: '#000F47',
    onGlow: '#FFFFFF',
    /** Top of the calm page gradient, e.g. behind the Account hero. */
    soft: '#E3E8F6',
  },
  /** Distinct colours that tell people apart, e.g. a person's accent bar in the shift plan. */
  person: {
    1: '#2E90FA',
    2: '#12B76A',
    3: '#F79009',
    4: '#EE46BC',
    5: '#7A5AF8',
    6: '#06AED4',
    7: '#F04438',
    8: '#84CC16',
  },
  material: {
    fill: 'rgba(255, 255, 255, 0.55)',
    solid: 'rgba(255, 255, 255, 0.96)',
    edge: 'rgba(255, 255, 255, 0.75)',
    border: 'rgba(16, 24, 40, 0.08)',
    highlight: 'rgba(16, 24, 40, 0.07)',
    shadow: 'rgba(16, 24, 40, 0.14)',
  },
  shadow: {
    sm: '0 1px 2px rgba(16, 24, 40, 0.05)',
    md: '0 4px 8px -2px rgba(16, 24, 40, 0.1)',
  },
  layout: { sidebarExpanded: 240, sidebarCollapsed: 64, topbarHeight: 64 },
} as const;

/** Type of the full token set. */
export type Tokens = typeof tokens;

/** Name of a colour token. */
export type ColorToken = keyof typeof tokens.color;
