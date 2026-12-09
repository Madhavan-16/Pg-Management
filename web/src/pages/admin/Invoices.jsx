import { useState } from 'react';
import {
  Box,
  Button,
  Card,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Grid,
  MenuItem,
  Stack,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import { DataGrid } from '@mui/x-data-grid';
import AutorenewIcon from '@mui/icons-material/Autorenew';
import AddIcon from '@mui/icons-material/Add';
import api from '../../api/client';
import { useApiMutation, useApiQuery } from '../../api/hooks';
import { useBranch } from '../../auth/BranchContext';
import PageHeader from '../../components/PageHeader';
import ProcessHelp from '../../components/ProcessHelp';
import FormDialog from '../../components/FormDialog';
import StatusChip from '../../components/StatusChip';
import TenantPicker from '../../components/TenantPicker';
import { ENUMS, currentMonth, formatCurrency, formatDate, formatMonth, labelize, toOptions, today } from '../../utils/format';

function InvoiceDetailDialog({ invoiceId, onClose }) {
  const [paying, setPaying] = useState(false);
  const [editing, setEditing] = useState(false);
  const { data: invoice } = useApiQuery('invoice', `/invoices/${invoiceId}`, {}, { enabled: Boolean(invoiceId) });
  const invalidate = ['invoice', 'invoices', 'payments', 'dashboard'];
  const pay = useApiMutation((p) => api.post(`/invoices/${invoiceId}/payments`, p), { invalidate, success: 'Payment recorded', onSuccess: () => setPaying(false) });
  const update = useApiMutation((p) => api.patch(`/invoices/${invoiceId}`, p), { invalidate, success: 'Invoice updated', onSuccess: () => setEditing(false) });
  const refresh = useApiMutation(() => api.post(`/invoices/${invoiceId}/refresh-charges`), { invalidate, success: 'Charges recalculated' });

  const editable = invoice && !['cancelled', 'paid'].includes(invoice.status);
  const lines = invoice
    ? [
        ['Rent', invoice.rent_amount],
        ['Electricity (previous month)', invoice.electricity_amount],
        ['Parking', invoice.parking_amount],
        ['Other charges', invoice.other_charges],
        ['Discount', -invoice.discount],
      ]
    : [];

  return (
    <Dialog open={Boolean(invoiceId)} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>
        <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <span>{invoice?.invoice_number || 'Invoice'}</span>
          {invoice && <StatusChip value={invoice.status} size="medium" />}
        </Stack>
      </DialogTitle>
      {invoice && (
        <DialogContent dividers>
          <Grid container spacing={2} sx={{ mb: 2 }}>
            {[
              ['Tenant', invoice.tenant_name],
              ['Room', invoice.room_number || '—'],
              ['Month', formatMonth(invoice.billing_month)],
              ['Due date', formatDate(invoice.due_date)],
            ].map(([label, value]) => (
              <Grid key={label} size={6}>
                <Typography variant="caption" color="text.secondary">
                  {label}
                </Typography>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  {value}
                </Typography>
              </Grid>
            ))}
          </Grid>
          <Table size="small">
            <TableBody>
              {lines.map(([label, amount]) => (
                <TableRow key={label}>
                  <TableCell>{label}</TableCell>
                  <TableCell align="right">{formatCurrency(amount)}</TableCell>
                </TableRow>
              ))}
              <TableRow>
                <TableCell sx={{ fontWeight: 700 }}>Total</TableCell>
                <TableCell align="right" sx={{ fontWeight: 700 }}>
                  {formatCurrency(invoice.total_amount)}
                </TableCell>
              </TableRow>
              <TableRow>
                <TableCell>Paid</TableCell>
                <TableCell align="right" sx={{ color: 'success.main' }}>
                  {formatCurrency(invoice.paid_amount)}
                </TableCell>
              </TableRow>
              <TableRow>
                <TableCell sx={{ fontWeight: 700 }}>Balance</TableCell>
                <TableCell align="right" sx={{ fontWeight: 700, color: invoice.balance > 0 ? 'error.main' : 'success.main' }}>
                  {formatCurrency(invoice.balance)}
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
          {invoice.notes && (
            <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
              Notes: {invoice.notes}
            </Typography>
          )}

          <Divider sx={{ my: 2 }} />
          <Typography variant="subtitle2" gutterBottom>
            Payments
          </Typography>
          {invoice.payments.length ? (
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Date</TableCell>
                  <TableCell>Method</TableCell>
                  <TableCell>Reference</TableCell>
                  <TableCell align="right">Amount</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {invoice.payments.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell>{formatDate(p.paid_on)}</TableCell>
                    <TableCell>{labelize(p.method)}</TableCell>
                    <TableCell>{p.reference || '—'}</TableCell>
                    <TableCell align="right">{formatCurrency(p.amount)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <Typography variant="body2" color="text.secondary">
              No payments recorded yet.
            </Typography>
          )}
        </DialogContent>
      )}
      <DialogActions sx={{ flexWrap: 'wrap', gap: 1 }}>
        {editable && (
          <>
            <Button color="error" onClick={() => update.mutate({ cancel: true })} disabled={invoice.paid_amount > 0}>
              Cancel invoice
            </Button>
            <Button onClick={() => refresh.mutate()} startIcon={<AutorenewIcon />}>
              Recalculate
            </Button>
            <Button onClick={() => setEditing(true)}>Adjust</Button>
            <Button variant="contained" onClick={() => setPaying(true)}>
              Record payment
            </Button>
          </>
        )}
        <Button onClick={onClose}>Close</Button>
      </DialogActions>

      <FormDialog
        open={paying}
        title="Record payment"
        fields={[
          { name: 'amount', label: 'Amount (₹)', type: 'number', required: true, size: 6 },
          { name: 'method', label: 'Method', type: 'select', required: true, options: toOptions(ENUMS.paymentMethods), size: 6 },
          { name: 'paid_on', label: 'Paid on', type: 'date', size: 6 },
          { name: 'reference', label: 'Reference / UTR', size: 6 },
          { name: 'notes', label: 'Notes', type: 'textarea' },
        ]}
        initialValues={{ amount: invoice?.balance, method: 'upi', paid_on: today() }}
        loading={pay.isPending}
        onClose={() => setPaying(false)}
        onSubmit={(p) => pay.mutate(p)}
        submitLabel="Record"
      />
      <FormDialog
        open={editing}
        title="Adjust invoice"
        fields={[
          { name: 'other_charges', label: 'Other charges (₹)', type: 'number', size: 6 },
          { name: 'discount', label: 'Discount (₹)', type: 'number', size: 6 },
          { name: 'due_date', label: 'Due date', type: 'date' },
          { name: 'notes', label: 'Notes', type: 'textarea' },
        ]}
        initialValues={invoice || {}}
        loading={update.isPending}
        onClose={() => setEditing(false)}
        onSubmit={(p) => update.mutate(p)}
      />
    </Dialog>
  );
}

export default function Invoices() {
  const { branchId, branches } = useBranch();
  const [tab, setTab] = useState(0);
  const [pagination, setPagination] = useState({ page: 0, pageSize: 20 });
  const [paymentPage, setPaymentPage] = useState({ page: 0, pageSize: 20 });
  const [month, setMonth] = useState(currentMonth());
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(null);
  const [dialog, setDialog] = useState(null);

  const { data, isFetching } = useApiQuery('invoices', '/invoices', {
    page: pagination.page + 1,
    size: pagination.pageSize,
    branch_id: branchId,
    month,
    status,
    search,
  });
  const { data: payments, isFetching: paymentsLoading } = useApiQuery(
    'payments',
    '/payments',
    { page: paymentPage.page + 1, size: paymentPage.pageSize, branch_id: branchId },
    { enabled: tab === 1 },
  );

  const generate = useApiMutation((p) => api.post('/invoices/generate', p), {
    invalidate: ['invoices', 'dashboard'],
    success: (r) => {
      const parts = [];
      if (r.created) parts.push(`${r.created} created`);
      if (r.updated) parts.push(`${r.updated} updated`);
      if (!parts.length) parts.push('Nothing to generate');
      if (r.skipped) parts.push(`${r.skipped} skipped`);
      return parts.join(', ');
    },
    onSuccess: () => setDialog(null),
  });
  const create = useApiMutation((p) => api.post('/invoices', p), {
    invalidate: ['invoices', 'dashboard'],
    success: 'Invoice created',
    onSuccess: (inv) => {
      setDialog(null);
      setSelected(inv.id);
    },
  });

  const columns = [
    { field: 'invoice_number', headerName: 'Invoice', minWidth: 170 },
    { field: 'tenant_name', headerName: 'Tenant', flex: 1, minWidth: 150 },
    { field: 'room_number', headerName: 'Room', width: 80 },
    { field: 'branch_name', headerName: 'Branch', flex: 1, minWidth: 130 },
    { field: 'billing_month', headerName: 'Month', width: 100, valueFormatter: (v) => formatMonth(v) },
    { field: 'total_amount', headerName: 'Total', width: 110, valueFormatter: (v) => formatCurrency(v) },
    { field: 'balance', headerName: 'Balance', width: 110, valueFormatter: (v) => formatCurrency(v) },
    { field: 'due_date', headerName: 'Due', width: 115, valueFormatter: (v) => formatDate(v) },
    { field: 'status', headerName: 'Status', width: 130, renderCell: ({ value }) => <StatusChip value={value} /> },
  ];

  const paymentColumns = [
    { field: 'paid_on', headerName: 'Date', width: 120, valueFormatter: (v) => formatDate(v) },
    { field: 'tenant_name', headerName: 'Tenant', flex: 1, minWidth: 150 },
    { field: 'invoice_number', headerName: 'Invoice', minWidth: 170 },
    { field: 'method', headerName: 'Method', width: 130, valueFormatter: (v) => labelize(v) },
    { field: 'reference', headerName: 'Reference', flex: 1, minWidth: 120 },
    { field: 'amount', headerName: 'Amount', width: 120, valueFormatter: (v) => formatCurrency(v) },
  ];

  return (
    <>
      <PageHeader
        title="Rent & Payments"
        subtitle="Full rent for the month, due by the 5th, plus the previous month's electricity"
        actions={
          <>
            <Button startIcon={<AddIcon />} onClick={() => setDialog('create')}>
              Single invoice
            </Button>
            <Button variant="contained" startIcon={<AutorenewIcon />} disabled={!branches.length} onClick={() => setDialog('generate')}>
              Generate monthly invoices
            </Button>
          </>
        }
      />
      <ProcessHelp
        severity="info"
        steps={[
          'Record all meter readings on Electricity for the previous month before generating rent.',
          'Generate monthly invoices once per branch per month (full rent + last month electricity + parking).',
          'Record payments here; use Recalculate on an invoice if meter readings were added late.',
        ]}
      />
      <Card>
        <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ px: 2, borderBottom: 1, borderColor: 'divider' }}>
          <Tab label="Invoices" />
          <Tab label="Payments" />
        </Tabs>
        {tab === 0 ? (
          <>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ p: 2 }}>
              <TextField type="month" label="Month" value={month} onChange={(e) => setMonth(e.target.value)} sx={{ maxWidth: 180 }} slotProps={{ inputLabel: { shrink: true } }} />
              <TextField select label="Status" value={status} onChange={(e) => setStatus(e.target.value)} sx={{ maxWidth: 180 }}>
                <MenuItem value="">All</MenuItem>
                {ENUMS.invoiceStatus.map((s) => (
                  <MenuItem key={s} value={s}>
                    {labelize(s)}
                  </MenuItem>
                ))}
              </TextField>
              <TextField placeholder="Search tenant or invoice no." value={search} onChange={(e) => setSearch(e.target.value)} sx={{ maxWidth: 320 }} />
              <Box sx={{ flex: 1 }}/>
              <Button size="small" onClick={() => setMonth('')}>
                All months
              </Button>
            </Stack>
            <DataGrid
              autoHeight
              rows={data?.items || []}
              columns={columns}
              rowCount={data?.total || 0}
              loading={isFetching}
              paginationMode="server"
              paginationModel={pagination}
              onPaginationModelChange={setPagination}
              pageSizeOptions={[10, 20, 50, 100]}
              onRowClick={({ row }) => setSelected(row.id)}
              disableColumnMenu
              sx={{ border: 0, '& .MuiDataGrid-row': { cursor: 'pointer' } }}
            />
          </>
        ) : (
          <DataGrid
            autoHeight
            rows={payments?.items || []}
            columns={paymentColumns}
            rowCount={payments?.total || 0}
            loading={paymentsLoading}
            paginationMode="server"
            paginationModel={paymentPage}
            onPaginationModelChange={setPaymentPage}
            pageSizeOptions={[10, 20, 50, 100]}
            disableRowSelectionOnClick
            disableColumnMenu
            sx={{ border: 0 }}
          />
        )}
      </Card>

      <InvoiceDetailDialog invoiceId={selected} onClose={() => setSelected(null)} />

      <FormDialog
        open={dialog === 'generate'}
        title="Generate monthly invoices"
        fields={[
          { name: 'branch_id', label: 'Branch', type: 'select', required: true, options: branches.map((b) => ({ value: b.id, label: b.name })) },
          { name: 'billing_month', label: 'Billing month', type: 'month', required: true, size: 6 },
          { name: 'due_day', label: 'Due day of month', type: 'number', size: 6, min: 1 },
        ]}
        initialValues={{ branch_id: branchId || branches[0]?.id, billing_month: currentMonth(), due_day: 5 }}
        loading={generate.isPending}
        onClose={() => setDialog(null)}
        onSubmit={(p) => generate.mutate(p)}
        submitLabel="Generate"
      >
        <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
          One invoice per tenant for this month: full rent, due by the 5th, plus electricity recorded for the previous month.
          Run it again to recalculate those same invoices. Payments stay, and a second invoice is not created.
        </Typography>
      </FormDialog>
      <FormDialog
        open={dialog === 'create'}
        title="Create invoice"
        fields={[
          { name: 'tenant', label: 'Tenant', render: ({ value, setValue }) => <TenantPicker value={value} onChange={setValue} branchId={branchId} required /> },
          { name: 'billing_month', label: 'Billing month', type: 'month', required: true, size: 6 },
          { name: 'due_date', label: 'Due date', type: 'date', size: 6 },
          { name: 'other_charges', label: 'Other charges (₹)', type: 'number', size: 6 },
          { name: 'discount', label: 'Discount (₹)', type: 'number', size: 6 },
          { name: 'notes', label: 'Notes', type: 'textarea' },
        ]}
        initialValues={{ billing_month: currentMonth() }}
        loading={create.isPending}
        onClose={() => setDialog(null)}
        onSubmit={({ tenant, ...p }) => create.mutate({ ...p, tenant_id: tenant?.id })}
        submitLabel="Create"
      />
    </>
  );
}
