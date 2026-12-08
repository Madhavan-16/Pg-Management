import { MD3LightTheme } from 'react-native-paper';

export const theme = {
  ...MD3LightTheme,
  roundness: 3,
  colors: {
    ...MD3LightTheme.colors,
    primary: '#4f46e5',
    primaryContainer: '#e0e7ff',
    secondary: '#0ea5e9',
    secondaryContainer: '#e0f2fe',
    background: '#f5f6fa',
    surface: '#ffffff',
    error: '#dc2626',
  },
};

export const STATUS_COLORS = {
  active: '#16a34a',
  paid: '#16a34a',
  resolved: '#16a34a',
  available: '#16a34a',
  occupied: '#4f46e5',
  in_progress: '#0284c7',
  partially_paid: '#0284c7',
  open: '#d97706',
  pending: '#d97706',
  approved: '#16a34a',
  notice_period: '#d97706',
  important: '#d97706',
  medium: '#d97706',
  overdue: '#dc2626',
  urgent: '#dc2626',
  high: '#dc2626',
  rejected: '#dc2626',
  closed: '#6b7280',
  cancelled: '#6b7280',
  vacated: '#6b7280',
  low: '#6b7280',
  normal: '#6b7280',
};
