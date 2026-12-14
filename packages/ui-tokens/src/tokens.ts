/** Light-theme design tokens shared by the web dashboard and the mobile app. */
export const tokens = {
  color: {
    bg: '#FFFFFF',
    surface: '#F8F9FB',
    border: '#E4E7EC',
    borderStrong: '#667085',
    text: '#000F47',
    textMuted: '#475467',
    primary: '#1F6F5C',
    primaryText: '#FFFFFF',
    danger: '#B42318',
    warning: '#B54708',
    success: '#067647',
    openShift: '#F2F4F7',
  },
  space: { 0: 0, 1: 4, 2: 8, 3: 12, 4: 16, 5: 24, 6: 32, 7: 48, 8: 64 },
  radius: { sm: 4, md: 8, lg: 12, button: 12 },
  font: {
    family: 'Inter, system-ui, sans-serif',
    size: { xs: 12, sm: 14, md: 16, lg: 20, xl: 24 },
    weight: { regular: 400, medium: 500, semibold: 600 },
  },
  shadow: {
    sm: '0 1px 2px rgba(0, 15, 71, 0.05)',
    md: '0 4px 8px -2px rgba(0, 15, 71, 0.1)',
  },
  layout: { sidebarExpanded: 240, sidebarCollapsed: 64, topbarHeight: 64 },
} as const;

/** Type of the full token set. */
export type Tokens = typeof tokens;

/** Name of a colour token. */
export type ColorToken = keyof typeof tokens.color;
