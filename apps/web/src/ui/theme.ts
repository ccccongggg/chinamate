import { createTheme } from '@mui/material/styles';
import { colors, radius } from './colors';

// 令牌定义在 `./colors.ts`（服务端安全），这里只做再导出与 MUI 映射。
export { colors, radius };

const displayFont = ['"DM Serif Display"', 'Georgia', '"Times New Roman"', 'serif'].join(',');
const bodyFont = ['"DM Sans"', '"Noto Sans SC"', 'system-ui', '-apple-system', '"Segoe UI"', 'sans-serif'].join(',');

export const theme = createTheme({
  palette: {
    mode: 'light',
    primary: { main: colors.celadon, contrastText: '#FFFFFF' },
    secondary: { main: colors.amber, contrastText: colors.ink },
    warning: { main: colors.amber, contrastText: colors.ink },
    error: { main: colors.danger, contrastText: '#FFFFFF' },
    success: { main: colors.celadon, contrastText: '#FFFFFF' },
    background: { default: colors.paper, paper: '#FFFFFF' },
    text: { primary: colors.ink, secondary: colors.muted },
    divider: colors.border,
  },
  shape: { borderRadius: radius.card },
  typography: {
    fontFamily: bodyFont,
    h1: {
      fontFamily: displayFont,
      fontSize: '2.75rem',
      fontWeight: 400,
      lineHeight: 1.04,
      letterSpacing: '-0.03em',
    },
    h2: {
      fontFamily: displayFont,
      fontSize: '2.25rem',
      fontWeight: 400,
      lineHeight: 1.08,
      letterSpacing: '-0.025em',
    },
    h3: { fontFamily: bodyFont, fontSize: '1.0625rem', fontWeight: 700, lineHeight: 1.35 },
    h4: { fontFamily: bodyFont, fontSize: '1rem', fontWeight: 700, lineHeight: 1.4 },
    h5: { fontFamily: bodyFont, fontSize: '0.9375rem', fontWeight: 700, lineHeight: 1.4 },
    h6: { fontFamily: bodyFont, fontSize: '0.875rem', fontWeight: 700, lineHeight: 1.4 },
    body1: { fontSize: '0.9375rem', lineHeight: 1.6 },
    body2: { fontSize: '0.875rem', lineHeight: 1.6 },
    caption: { fontSize: '0.75rem', lineHeight: 1.5 },
    button: { fontSize: '0.875rem', fontWeight: 600, textTransform: 'none', letterSpacing: 0 },
    overline: { fontSize: '0.6875rem', fontWeight: 700, letterSpacing: '0.14em' },
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        html: { WebkitTextSizeAdjust: '100%' },
        body: {
          backgroundColor: 'transparent',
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
          minHeight: 48,
          minWidth: 44,
          borderRadius: 999,
          paddingInline: 20,
          textTransform: 'none',
          boxShadow: 'none',
        },
        contained: {
          backgroundColor: colors.celadon,
          color: '#FFFFFF',
          '&:hover': { backgroundColor: '#0F3A31' },
        },
        outlined: {
          borderColor: 'rgba(22, 72, 62, 0.16)',
          backgroundColor: 'rgba(255,255,255,0.86)',
          color: colors.ink,
          '&:hover': { borderColor: colors.celadon, backgroundColor: '#FFFFFF' },
        },
        text: { paddingInline: 12, color: colors.celadon },
      },
    },
    MuiIconButton: {
      styleOverrides: {
        root: {
          minWidth: 44,
          minHeight: 44,
          borderRadius: '50%',
          backgroundColor: 'rgba(255,255,255,0.8)',
          '&:hover': { backgroundColor: '#FFFFFF' },
        },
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
          border: '1px solid rgba(255,255,255,0.86)',
          borderRadius: 28,
          backgroundColor: 'rgba(255,255,255,0.78)',
          backdropFilter: 'blur(14px)',
          WebkitBackdropFilter: 'blur(14px)',
          boxShadow: '0 16px 40px rgba(22, 72, 62, 0.08)',
        },
      },
    },
    MuiChip: {
      styleOverrides: {
        root: { borderRadius: 999, fontWeight: 600 },
        filled: { backgroundColor: colors.celadonSoft, color: colors.celadon },
      },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          borderRadius: 20,
          backgroundColor: 'rgba(255,255,255,0.86)',
        },
        notchedOutline: { borderColor: 'rgba(22, 72, 62, 0.14)' },
      },
    },
    MuiInputLabel: {
      styleOverrides: { root: { color: colors.muted } },
    },
    MuiDivider: {
      styleOverrides: { root: { borderColor: colors.border } },
    },
    MuiAlert: {
      styleOverrides: { root: { borderRadius: 20, alignItems: 'flex-start' } },
    },
    MuiSnackbar: {
      defaultProps: { anchorOrigin: { vertical: 'bottom', horizontal: 'center' } },
    },
    MuiTabs: {
      styleOverrides: { indicator: { backgroundColor: colors.celadon, height: 3, borderRadius: 2 } },
    },
    MuiTab: {
      styleOverrides: { root: { textTransform: 'none', fontWeight: 600, minHeight: 44 } },
    },
    MuiListItemButton: {
      styleOverrides: { root: { borderRadius: 18 } },
    },
  },
});

export type AppTheme = typeof theme;
