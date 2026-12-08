import { useState } from 'react';
import {
  Box,
  Button,
  Card,
  Chip,
  LinearProgress,
  MenuItem,
  Stack,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import DownloadIcon from '@mui/icons-material/Download';
import { useSnackbar } from 'notistack';
import { downloadFile, errorMessage } from '../../api/client';
import { useApiQuery } from '../../api/hooks';
import { useBranch } from '../../auth/BranchContext';
import PageHeader from '../../components/PageHeader';
import EmptyState from '../../components/EmptyState';
import { ENUMS, currentMonth, formatCurrency, labelize } from '../../utils/format';

const REPORTS = [
  { key: 'occupancy', label: 'Occupancy' },
  { key: 'collection', label: 'Rent collection', monthly: true },
  { key: 'dues', label: 'Outstanding dues' },
  { key: 'electricity', label: 'Electricity', monthly: true },
  { key: 'tenants', label: 'Tenant register', status: true },
];

const MONEY_COLUMNS = new Set([
  'rent', 'electricity', 'parking', 'billed', 'collected', 'outstanding', 'total', 'paid', 'balance', 'per_tenant',
  'monthly_rent', 'deposit', 'rate', 'total_amount', 'total_outstanding', 'monthly_rent_roll',
]);

const formatCell = (key, value) => {
  if (value === null || value === undefined || value === '') return '—';
  if (MONEY_COLUMNS.has(key) && typeof value === 'number') return formatCurrency(value);
  if (key.endsWith('_rate') && typeof value === 'number') return `${value}%`;
  if (key === 'status') return labelize(value);
  return String(value);
};

export default function Reports() {
  const { branchId } = useBranch();
  const { enqueueSnackbar } = useSnackbar();
  const [tab, setTab] = useState(0);
  const [month, setMonth] = useState(currentMonth());
  const [status, setStatus] = useState('');
  const report = REPORTS[tab];
  const params = {
    branch_id: branchId,
    ...(report.monthly ? { month } : {}),
    ...(report.status ? { status } : {}),
  };
  const { data, isFetching } = useApiQuery('report', `/reports/${report.key}`, params);

  const download = async () => {
    try {
      await downloadFile(`/reports/${report.key}`, { ...params, format: 'csv' }, `${report.key}-report.csv`);
    } catch (error) {
      enqueueSnackbar(errorMessage(error), { variant: 'error' });
    }
  };

  return (
    <>
      <PageHeader
        title="Reports"
        subtitle="Operational and financial reports, exportable to CSV"
        actions={
          <Button variant="contained" startIcon={<DownloadIcon />} onClick={download} disabled={!data?.rows?.length}>
            Export CSV
          </Button>
        }
      />
      <Card>
        <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="scrollable" sx={{ px: 2, borderBottom: '1px solid #e5e7eb' }}>
          {REPORTS.map((r) => (
            <Tab key={r.key} label={r.label} />
          ))}
        </Tabs>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ alignItems: { md: 'center' }, p: 2 }} >
          {report.monthly && (
            <TextField type="month" label="Month" value={month} onChange={(e) => setMonth(e.target.value)} sx={{ maxWidth: 180 }} slotProps={{ inputLabel: { shrink: true } }} />
          )}
          {report.status && (
            <TextField select label="Status" value={status} onChange={(e) => setStatus(e.target.value)} sx={{ maxWidth: 180 }}>
              <MenuItem value="">All</MenuItem>
              {ENUMS.tenantStatus.map((s) => (
                <MenuItem key={s} value={s}>
                  {labelize(s)}
                </MenuItem>
              ))}
            </TextField>
          )}
          <Typography variant="subtitle1" sx={{ fontWeight: 600, flex: 1 }}>
            {data?.title}
          </Typography>
        </Stack>
        {data?.summary && (
          <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', px: 2, pb: 2 }} useFlexGap>
            {Object.entries(data.summary).map(([key, value]) =>
              typeof value === 'object' ? (
                Object.entries(value).map(([k, v]) => <Chip key={k} variant="outlined" label={`${labelize(k)}: ${formatCurrency(v)}`} />)
              ) : (
                <Chip key={key} color="primary" variant="outlined" label={`${labelize(key)}: ${formatCell(key, value)}`} />
              ),
            )}
          </Stack>
        )}
        {isFetching && <LinearProgress />}
        {data && !data.rows.length ? (
          <EmptyState title="No data for this report" />
        ) : (
          <TableContainer sx={{ maxHeight: '65vh' }}>
            <Table size="small" stickyHeader>
              <TableHead>
                <TableRow>
                  {data?.columns.map((c) => (
                    <TableCell key={c} sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}>
                      {labelize(c)}
                    </TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {data?.rows.map((row, i) => (
                  <TableRow key={i} hover>
                    {data.columns.map((c) => (
                      <TableCell key={c} sx={{ whiteSpace: 'nowrap' }}>
                        {formatCell(c, row[c])}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
        <Box sx={{ height: 8 }} />
      </Card>
    </>
  );
}
