import { useNavigate } from 'react-router-dom';
import { Button, Card, CardContent, CardHeader, Chip, Grid, Skeleton, Stack, Typography } from '@mui/material';
import BedIcon from '@mui/icons-material/BedOutlined';
import AccountBalanceWalletIcon from '@mui/icons-material/AccountBalanceWalletOutlined';
import ReportProblemIcon from '@mui/icons-material/ReportProblemOutlined';
import EventIcon from '@mui/icons-material/EventOutlined';
import { useApiQuery } from '../../api/hooks';
import PageHeader from '../../components/PageHeader';
import StatCard from '../../components/StatCard';
import StatusChip from '../../components/StatusChip';
import NoticeCard from '../../components/NoticeCard';
import EmptyState from '../../components/EmptyState';
import { formatCurrency, formatDate, formatMonth, labelize } from '../../utils/format';

export default function TenantHome() {
  const navigate = useNavigate();
  const { data, isLoading } = useApiQuery('me-dashboard', '/me/dashboard');

  if (isLoading || !data) return <Skeleton variant="rounded" height={300} />;
  const { tenant, current_invoice: invoice } = data;

  return (
    <>
      <PageHeader title={`Hi, ${tenant.full_name.split(' ')[0]} 👋`} subtitle={`${tenant.branch_name}`} />
      <Grid container spacing={2}>
        <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
          <StatCard title="Your room" value={tenant.room_number ? `${tenant.room_number} - ${tenant.bed_label}` : 'Not allocated'} subtitle={`Rent ${formatCurrency(tenant.monthly_rent)}/month`} icon={<BedIcon />} />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
          <StatCard title="Outstanding balance" value={formatCurrency(data.outstanding_balance)} color={data.outstanding_balance > 0 ? 'error' : 'success'} subtitle={data.outstanding_balance > 0 ? 'Please pay at the earliest' : 'All dues cleared'} icon={<AccountBalanceWalletIcon />} />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
          <StatCard title="Open complaints" value={data.open_complaints} color="warning" icon={<ReportProblemIcon />} />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
          <StatCard title="Staying since" value={formatDate(tenant.check_in_date)} color="secondary" subtitle={`Status: ${labelize(tenant.status)}`} icon={<EventIcon />} />
        </Grid>

        <Grid size={{ xs: 12, md: 6 }}>
          <Card sx={{ height: '100%' }}>
            <CardHeader title="Latest invoice" action={<Button onClick={() => navigate('/portal/invoices')}>View all</Button>} />
            <CardContent>
              {invoice ? (
                <Stack spacing={1}>
                  <Stack direction="row" sx={{ justifyContent: 'space-between' }}>
                    <Typography variant="h6">{formatMonth(invoice.billing_month)}</Typography>
                    <StatusChip value={invoice.status} />
                  </Stack>
                  {[
                    ['Rent', invoice.rent_amount],
                    ['Electricity', invoice.electricity_amount],
                    ['Parking', invoice.parking_amount],
                    ['Other', invoice.other_charges - invoice.discount],
                  ].map(([l, v]) => (
                    <Stack key={l} direction="row" sx={{ justifyContent: 'space-between' }}>
                      <Typography color="text.secondary">{l}</Typography>
                      <Typography>{formatCurrency(v)}</Typography>
                    </Stack>
                  ))}
                  <Stack direction="row" sx={{ justifyContent: 'space-between', pt: 1, borderTop: '1px solid #eee' }}>
                    <Typography sx={{ fontWeight: 700 }}>Total · due {formatDate(invoice.due_date)}</Typography>
                    <Typography sx={{ fontWeight: 700 }}>{formatCurrency(invoice.total_amount)}</Typography>
                  </Stack>
                </Stack>
              ) : (
                <EmptyState title="No invoices yet" />
              )}
            </CardContent>
          </Card>
        </Grid>

        <Grid size={{ xs: 12, md: 6 }}>
          <Card sx={{ height: '100%' }}>
            <CardHeader title="My stay" />
            <CardContent>
              <Stack spacing={1}>
                {[
                  ['Branch', tenant.branch_name],
                  ['Security deposit', formatCurrency(tenant.security_deposit)],
                  ['Phone', tenant.phone],
                  ['Email', tenant.email],
                  ['Emergency contact', tenant.emergency_contact_name ? `${tenant.emergency_contact_name} (${tenant.emergency_contact_phone || '—'})` : '—'],
                ].map(([l, v]) => (
                  <Stack key={l} direction="row" spacing={2} sx={{ justifyContent: 'space-between' }}>
                    <Typography color="text.secondary">{l}</Typography>
                    <Typography sx={{ textAlign: 'right' }}>{v}</Typography>
                  </Stack>
                ))}
                <Typography color="text.secondary" sx={{ pt: 1 }}>
                  Vehicles
                </Typography>
                <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
                  {data.vehicles.length
                    ? data.vehicles.map((v) => <Chip key={v.id} label={`${v.registration_number} · ${labelize(v.vehicle_type)}${v.parking_slot ? ` · Slot ${v.parking_slot}` : ''}`} />)
                    : <Typography variant="body2">No vehicles registered</Typography>}
                </Stack>
              </Stack>
            </CardContent>
          </Card>
        </Grid>

        <Grid size={12}>
          <Typography variant="h6" sx={{ mb: 1 }}>
            Latest notices
          </Typography>
          <Stack spacing={2}>
            {data.latest_notices.map((n) => (
              <NoticeCard key={n.id} notice={n} />
            ))}
            {!data.latest_notices.length && <EmptyState title="No notices" />}
          </Stack>
        </Grid>
      </Grid>
    </>
  );
}
