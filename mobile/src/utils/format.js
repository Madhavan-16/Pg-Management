import dayjs from 'dayjs';

export const formatCurrency = (value) =>
  `₹${Number(value || 0).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

export const formatDate = (value) => (value ? dayjs(value).format('DD MMM YYYY') : '—');

export const formatMonth = (value) => (value ? dayjs(value).format('MMM YYYY') : '—');

export const fromNow = (value) => {
  if (!value) return '';
  const minutes = dayjs().diff(dayjs(value), 'minute');
  if (minutes < 60) return `${Math.max(minutes, 0)}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return days < 30 ? `${days}d ago` : formatDate(value);
};

export const labelize = (value) =>
  value ? String(value).replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : '—';

export const ENUMS = {
  complaintCategories: ['electrical', 'plumbing', 'cleaning', 'internet', 'food', 'furniture', 'security', 'other'],
  complaintPriorities: ['low', 'medium', 'high', 'urgent'],
  complaintStatus: ['open', 'in_progress', 'resolved', 'closed', 'rejected'],
  paymentMethods: ['upi', 'cash', 'card', 'bank_transfer', 'cheque'],
  noticeCategories: ['general', 'maintenance', 'payment', 'event', 'emergency'],
  noticePriorities: ['normal', 'important', 'urgent'],
  genders: ['male', 'female', 'other'],
};

export const DOCUMENT_TYPES = ['aadhaar', 'pan', 'passport', 'driving_license', 'voter_id', 'other'];

const DOCUMENT_LABELS = {
  aadhaar: 'Aadhaar',
  pan: 'PAN',
  passport: 'Passport',
  driving_license: 'Driving License',
  voter_id: 'Voter ID',
  other: 'Other',
};

export const documentTypeLabel = (value) => DOCUMENT_LABELS[value] || labelize(value);

export const formatBytes = (bytes) => {
  if (!bytes) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

export const todayISO = () => dayjs().format('YYYY-MM-DD');

export const isISODate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value) && dayjs(value).isValid();
