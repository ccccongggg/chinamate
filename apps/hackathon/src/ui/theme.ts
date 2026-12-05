import { createTheme } from '@mui/material/styles';
import { colors, radius } from './colors';

// 令牌定义在 `./colors.ts`（服务端安全），这里只做再导出与 MUI 映射。
export { colors, radius };

export const theme = createTheme({
  palette: {
    mode: 'light',
    primary: { main: colors.celadon, contrastText: '#FFFFFF' },
    secondary: { main: colors.amber, contrastText: colors.ink },
    warning: { main: colors.amber, contrastText: colors.ink },
    error: { main: colors.danger, contrastText: '#FFFFFF' },
    success: { main: colors.celadon, contrastText: '#FFFFFF' },
    background: { default: colors.paper, paper: colors.surface },
    text: { primary: colors.ink, secondary: colors.muted },
    divider: colors.border,
  },
  shape: { borderRadius: radius.card },
  typography: {
    fontFamily: [
      'Inter',
      '"Noto Sans SC"',
      'system-ui',
      '-apple-system',
      '"Segoe UI"',
      'Roboto',
      'sans-serif',
    ].join(','),
    h1: { fontSize: '2rem', fontWeight: 600, lineHeight: 1.2, letterSpacing: '-0.02em' },
    h2: { fontSize: '1.5rem', fontWeight: 600, lineHeight: 1.3, letterSpacing: '-0.01em' },
    h3: { fontSize: '1.25rem', fontWeight: 600, lineHeight: 1.35 },
    h4: { fontSize: '1.125rem', fontWeight: 600, lineHeight: 1.4 },
    h5: { fontSize: '1rem', fontWeight: 600, lineHeight: 1.4 },
    h6: { fontSize: '0.9375rem', fontWeight: 600, lineHeight: 1.4 },
    body1: { fontSize: '0.9375rem', lineHeight: 1.6 },
    body2: { fontSize: '0.875rem', lineHeight: 1.6 },
    caption: { fontSize: '0.75rem', lineHeight: 1.5 },
    button: { fontSize: '0.9375rem', fontWeight: 600, textTransform: 'none' },
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        html: { WebkitTextSizeAdjust: '100%' },
        body: {
          backgroundColor: colors.paper,
          color: colors.ink,
          overscrollBehaviorY: 'none',
        },
        '::selection': { backgroundColor: colors.celadonSoft },
      },
    },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: {
          minHeight: 44,
          minWidth: 44,
          borderRadius: radius.control,
          paddingInline: 18,
          textTransform: 'none',
        },
        outlined: { borderColor: colors.border, color: colors.ink },
        text: { paddingInline: 12 },
      },
    },
    MuiIconButton: {
      styleOverrides: {
        root: { minWidth: 44, minHeight: 44, borderRadius: radius.control },
      },
    },
    MuiPaper: {
      styleOverrides: {
        root: { backgroundImage: 'none' },
      },
    },
    MuiCard: {
      defaultProps: { elevation: 0 },
      styleOverrides: {
        root: {
          border: `1px solid ${colors.border}`,
          borderRadius: radius.card,
          boxShadow: '0 1px 2px rgba(27, 26, 23, 0.04)',
        },
      },
    },
    MuiChip: {
      styleOverrides: {
        root: { borderRadius: radius.pill, fontWeight: 500 },
      },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          borderRadius: radius.control,
          backgroundColor: colors.surface,
        },
        notchedOutline: { borderColor: colors.border },
      },
    },
    MuiInputLabel: {
      styleOverrides: {
        root: { color: colors.muted },
      },
    },
    MuiDivider: {
      styleOverrides: { root: { borderColor: colors.border } },
    },
    MuiAlert: {
      styleOverrides: {
        root: { borderRadius: radius.card, alignItems: 'flex-start' },
      },
    },
    MuiSnackbar: {
      defaultProps: { anchorOrigin: { vertical: 'bottom', horizontal: 'center' } },
    },
    MuiTabs: {
      styleOverrides: {
        indicator: { backgroundColor: colors.celadon, height: 3, borderRadius: 2 },
      },
    },
    MuiTab: {
      styleOverrides: { root: { textTransform: 'none', fontWeight: 600, minHeight: 44 } },
    },
    MuiListItemButton: {
      styleOverrides: { root: { borderRadius: radius.control } },
    },
  },
});

export type AppTheme = typeof theme;
