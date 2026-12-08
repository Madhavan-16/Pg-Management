import dayjs from 'dayjs';

const currencyFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
});

export const formatCurrency = (value) => currencyFormatter.format(Number(value || 0));

export const formatDate = (value) => (value ? dayjs(value).format('DD MMM YYYY') : '—');

export const formatDateTime = (value) => (value ? dayjs(value).format('DD MMM YYYY, hh:mm A') : '—');

export const formatMonth = (value) => (value ? dayjs(value).format('MMM YYYY') : '—');

export const fromNow = (value) => {
  if (!value) return '';
  const minutes = dayjs().diff(dayjs(value), 'minute');
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return days < 30 ? `${days}d ago` : formatDate(value);
};

export const currentMonth = () => dayjs().format('YYYY-MM');

export const today = () => dayjs().format('YYYY-MM-DD');

export const labelize = (value) =>
  value ? String(value).replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase()) : '—';

export const toOptions = (values) => values.map((value) => ({ value, label: labelize(value) }));

export const sharingLabel = (capacity) => (Number(capacity) === 1 ? 'Single' : `${capacity}-sharing`);

export const placeLabel = (place) => {
  if (!place) return '';
  const number = place.room_number ?? '';
  if (place.is_hall && !String(number).toLowerCase().includes('hall')) return `Hall ${number}`;
  if (place.is_hall) return String(number);
  return `Room ${number}`;
};

export const ENUMS = {
  tenantStatus: ['active', 'notice_period', 'vacated'],
  genders: ['male', 'female', 'other'],
  vehicleTypes: ['two_wheeler', 'four_wheeler', 'bicycle'],
  invoiceStatus: ['pending', 'partially_paid', 'paid', 'overdue', 'cancelled'],
  paymentMethods: ['upi', 'cash', 'card', 'bank_transfer', 'cheque'],
  complaintCategories: ['electrical', 'plumbing', 'cleaning', 'internet', 'food', 'furniture', 'security', 'other'],
  complaintPriorities: ['low', 'medium', 'high', 'urgent'],
  complaintStatus: ['open', 'in_progress', 'resolved', 'closed', 'rejected'],
  noticeCategories: ['general', 'maintenance', 'payment', 'event', 'emergency'],
  noticePriorities: ['normal', 'important', 'urgent'],
  idProofs: ['Aadhaar', 'PAN', 'Passport', 'Driving License', 'Voter ID'],
  applicationStatus: ['pending', 'approved', 'rejected'],
};

export const DOCUMENT_TYPES = [
  { value: 'aadhaar', label: 'Aadhaar' },
  { value: 'pan', label: 'PAN' },
  { value: 'passport', label: 'Passport' },
  { value: 'driving_license', label: 'Driving License' },
  { value: 'voter_id', label: 'Voter ID' },
  { value: 'other', label: 'Other' },
];

export const documentTypeLabel = (value) => DOCUMENT_TYPES.find((t) => t.value === value)?.label || labelize(value);

export const formatBytes = (bytes) => {
  if (!bytes) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

export const MAX_UPLOAD_MB = 5;
export const ACCEPTED_DOCUMENT_TYPES = 'image/jpeg,image/png,image/webp,application/pdf';
