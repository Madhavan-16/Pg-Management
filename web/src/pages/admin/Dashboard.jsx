import { Box, Card, CardContent, CardHeader, Grid, LinearProgress, List, ListItem, ListItemText, Skeleton, Stack, Typography } from '@mui/material';
import { BarChart } from '@mui/x-charts/BarChart';
import { PieChart } from '@mui/x-charts/PieChart';
import BedIcon from '@mui/icons-material/BedOutlined';
import PeopleIcon from '@mui/icons-material/PeopleAltOutlined';
import PaymentsIcon from '@mui/icons-material/PaymentsOutlined';
import WarningIcon from '@mui/icons-material/WarningAmberOutlined';
import ReportProblemIcon from '@mui/icons-material/ReportProblemOutlined';
import ParkingIcon from '@mui/icons-material/LocalParkingOutlined';
import { useApiQuery } from '../../api/hooks';
import { useBranch } from '../../auth/BranchContext';
import PageHeader from '../../components/PageHeader';
import StatCard from '../../components/StatCard';
import StatusChip from '../../components/StatusChip';
import EmptyState from '../../components/EmptyState';
import { formatCurrency, formatMonth, fromNow, labelize } from '../../utils/format';

export default function Dashboard() {
  const { branchId } = useBranch();
  const { data, isLoading } = useApiQuery('dashboard', '/dashboard', { branch_id: branchId });

  if (isLoading || !data) {
    return (
      <Grid container spacing={2}>
        {Array.from({ length: 6 }).map((_, i) => (
          <Grid key={i} size={{ xs: 12, sm: 6, lg: 4 }}>
            <Skeleton variant="rounded" height={110} />
          </Grid>
        ))}
      </Grid>
    );
  }

  const stats = [
    { title: 'Bed occupancy', value: `${data.occupancy_rate}%`, subtitle: `${data.occupied_beds} of ${data.total_beds} beds · ${data.available_beds} free`, icon: <BedIcon />, color: 'primary' },
    { title: 'Active tenants', value: data.active_tenants, subtitle: `${data.new_tenants_this_month} new · ${data.tenants_on_notice} on notice`, icon: <PeopleIcon />, color: 'secondary' },
    { title: `Collected (${formatMonth(data.current_month)})`, value: formatCurrency(data.collected_this_month), subtitle: `Billed ${formatCurrency(data.billed_this_month)}`, icon: <PaymentsIcon />, color: 'success' },
    { title: 'Outstanding dues', value: formatCurrency(data.outstanding_dues), subtitle: `${data.overdue_invoices} overdue invoices`, icon: <WarningIcon />, color: 'warning' },
    { title: 'Open complaints', value: data.open_complaints, subtitle: 'Open + in progress', icon: <ReportProblemIcon />, color: 'error' },
    { title: 'Parked vehicles', value: data.total_vehicles, subtitle: `${data.total_branches} branches · ${data.total_rooms} rooms`, icon: <ParkingIcon />, color: 'info' },
  ];

  return (
    <>
      <PageHeader title="Dashboard" subtitle="Overview of occupancy, collections and operations" />
      <Grid container spacing={2}>
        {stats.map((s) => (
          <Grid key={s.title} size={{ xs: 12, sm: 6, lg: 4 }}>
            <StatCard {...s} />
          </Grid>
        ))}

        <Grid size={{ xs: 12, lg: 8 }}>
          <Card>
            <CardHeader title="Revenue trend" subheader="Billed vs collected, last 6 months" />
            <CardContent>
              <BarChart
                height={300}
                xAxis={[{ scaleType: 'band', data: data.revenue_trend.map((r) => r.month) }]}
                series={[
                  { data: data.revenue_trend.map((r) => r.billed), label: 'Billed', color: '#a5b4fc', valueFormatter: formatCurrency },
                  { data: data.revenue_trend.map((r) => r.collected), label: 'Collected', color: '#4f46e5', valueFormatter: formatCurrency },
                ]}
                yAxis={[{ valueFormatter: (v) => `₹${(v / 1000).toFixed(0)}k`, width: 60 }]}
              />
            </CardContent>
          </Card>
        </Grid>

        <Grid size={{ xs: 12, lg: 4 }}>
          <Card sx={{ height: '100%' }}>
            <CardHeader title="Open complaints by category" />
            <CardContent>
              {data.complaints_by_category.length ? (
                <PieChart
                  height={260}
                  series={[
                    {
                      data: data.complaints_by_category.map((c, i) => ({ id: i, value: c.count, label: labelize(c.label) })),
                      innerRadius: 50,
                      paddingAngle: 2,
                      cornerRadius: 4,
                    },
                  ]}
                />
              ) : (
                <EmptyState title="No open complaints" />
              )}
            </CardContent>
          </Card>
        </Grid>

        <Grid size={{ xs: 12, md: 6 }}>
          <Card sx={{ height: '100%' }}>
            <CardHeader title="Branch occupancy" />
            <CardContent>
              <Stack spacing={2.5}>
                {data.branch_occupancy.map((b) => (
                  <Box key={b.branch_id}>
                    <Stack direction="row" sx={{ justifyContent: 'space-between', mb: 0.5 }}>
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>
                        {b.branch_name}
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        {b.occupied_beds}/{b.total_beds} beds · {b.occupancy_rate}%
                      </Typography>
                    </Stack>
                    <LinearProgress variant="determinate" value={b.occupancy_rate} sx={{ height: 8, borderRadius: 4 }} />
                  </Box>
                ))}
                {!data.branch_occupancy.length && <EmptyState title="No branches yet" />}
              </Stack>
            </CardContent>
          </Card>
        </Grid>

        <Grid size={{ xs: 12, md: 6 }}>
          <Card sx={{ height: '100%' }}>
            <CardHeader title="Recent open complaints" />
            <List dense>
              {data.recent_complaints.map((c) => (
                <ListItem key={c.id} secondaryAction={<StatusChip value={c.priority} />}>
                  <ListItemText
                    primary={c.title}
                    secondary={`${c.tenant_name} · ${c.branch_name}${c.room_number ? ` · Room ${c.room_number}` : ''} · ${fromNow(c.created_at)}`}
                  />
                </ListItem>
              ))}
              {!data.recent_complaints.length && <EmptyState title="All caught up" />}
            </List>
          </Card>
        </Grid>
      </Grid>
    </>
  );
}
