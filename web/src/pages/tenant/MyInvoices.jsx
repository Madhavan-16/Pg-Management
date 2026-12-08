import { useState } from 'react';
import { Accordion, AccordionDetails, AccordionSummary, LinearProgress, Stack, Table, TableBody, TableCell, TableRow, Typography } from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import { useApiQuery } from '../../api/hooks';
import PageHeader from '../../components/PageHeader';
import StatusChip from '../../components/StatusChip';
import EmptyState from '../../components/EmptyState';
import { formatCurrency, formatDate, formatMonth, labelize } from '../../utils/format';

function InvoicePayments({ id }) {
  const { data } = useApiQuery('me-invoice', `/me/invoices/${id}`);
  if (!data) return <LinearProgress />;
  if (!data.payments.length) return <Typography variant="body2" color="text.secondary">No payments yet.</Typography>;
  return (
    <Table size="small">
      <TableBody>
        {data.payments.map((p) => (
          <TableRow key={p.id}>
            <TableCell>{formatDate(p.paid_on)}</TableCell>
            <TableCell>{labelize(p.method)}</TableCell>
            <TableCell>{p.reference || '—'}</TableCell>
            <TableCell align="right">{formatCurrency(p.amount)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export default function MyInvoices() {
  const { data = [], isLoading } = useApiQuery('me-invoices', '/me/invoices');
  const [expanded, setExpanded] = useState(null);

  return (
    <>
      <PageHeader title="My payments" subtitle="Monthly invoices and payment history" />
      {isLoading && <LinearProgress />}
      {!isLoading && !data.length && <EmptyState title="No invoices yet" />}
      {data.map((inv) => (
        <Accordion key={inv.id} expanded={expanded === inv.id} onChange={(_, open) => setExpanded(open ? inv.id : null)} disableGutters sx={{ mb: 1, border: '1px solid #e5e7eb', '&:before': { display: 'none' } }} elevation={0}>
          <AccordionSummary expandIcon={<ExpandMoreIcon />}>
            <Stack direction="row" spacing={2} sx={{ alignItems: 'center', justifyContent: 'space-between', width: '100%', pr: 2 }} >
              <div>
                <Typography sx={{ fontWeight: 700 }}>{formatMonth(inv.billing_month)}</Typography>
                <Typography variant="caption" color="text.secondary">
                  {inv.invoice_number} · due {formatDate(inv.due_date)}
                </Typography>
              </div>
              <Stack direction="row" spacing={2} sx={{ alignItems: 'center' }}>
                <Typography sx={{ fontWeight: 600 }}>{formatCurrency(inv.total_amount)}</Typography>
                <StatusChip value={inv.status} />
              </Stack>
            </Stack>
          </AccordionSummary>
          <AccordionDetails>
            <Table size="small" sx={{ mb: 2 }}>
              <TableBody>
                {[
                  ['Rent', inv.rent_amount],
                  ['Electricity share', inv.electricity_amount],
                  ['Parking', inv.parking_amount],
                  ['Other charges', inv.other_charges],
                  ['Discount', -inv.discount],
                  ['Paid', inv.paid_amount],
                  ['Balance', inv.balance],
                ].map(([l, v]) => (
                  <TableRow key={l}>
                    <TableCell sx={{ fontWeight: l === 'Balance' ? 700 : 400 }}>{l}</TableCell>
                    <TableCell align="right" sx={{ fontWeight: l === 'Balance' ? 700 : 400 }}>
                      {formatCurrency(v)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <Typography variant="subtitle2" gutterBottom>
              Payments
            </Typography>
            {expanded === inv.id && <InvoicePayments id={inv.id} />}
          </AccordionDetails>
        </Accordion>
      ))}
    </>
  );
}
