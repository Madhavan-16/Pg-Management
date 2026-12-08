import { Chip } from '@mui/material';
import { labelize } from '../utils/format';

const COLORS = {
  active: 'success',
  available: 'success',
  paid: 'success',
  resolved: 'success',
  closed: 'default',
  occupied: 'primary',
  in_progress: 'info',
  open: 'warning',
  pending: 'warning',
  approved: 'success',
  verified: 'success',
  partially_paid: 'info',
  notice_period: 'warning',
  maintenance: 'default',
  overdue: 'error',
  rejected: 'error',
  vacated: 'default',
  cancelled: 'default',
  urgent: 'error',
  high: 'error',
  important: 'warning',
  medium: 'warning',
  low: 'default',
  normal: 'default',
};

export default function StatusChip({ value, size = 'small', variant }) {
  if (!value) return null;
  const color = COLORS[value] || 'default';
  return <Chip size={size} label={labelize(value)} color={color} variant={variant || (color === 'default' ? 'outlined' : 'filled')} />;
}
