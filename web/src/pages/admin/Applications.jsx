import { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Grid,
  MenuItem,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import { DataGrid } from '@mui/x-data-grid';
import PdfIcon from '@mui/icons-material/PictureAsPdfOutlined';
import api from '../../api/client';
import { useApiMutation, useApiQuery } from '../../api/hooks';
import { useBranch } from '../../auth/BranchContext';
import PageHeader from '../../components/PageHeader';
import StatusChip from '../../components/StatusChip';
import DocumentViewer, { useDocumentUrl } from '../../components/DocumentViewer';
import DocumentsPanel from '../../components/DocumentsPanel';
import { documentTypeLabel, formatCurrency, formatDate, formatDateTime, labelize, placeLabel, today } from '../../utils/format';

const INVALIDATE = ['applications', 'applications-count', 'application', 'tenants', 'beds-available', 'rooms', 'dashboard', 'branches'];

function DocumentThumb({ document, onOpen }) {
  const isPdf = document.content_type === 'application/pdf';
  const { url, loading } = useDocumentUrl(document.id, !isPdf);
  return (
    <Box
      onClick={() => onOpen(document)}
      sx={{ width: 150, cursor: 'pointer', border: '1px solid #e5e7eb', borderRadius: 2, overflow: 'hidden', '&:hover': { boxShadow: 2 } }}
    >
      <Box sx={{ height: 100, display: 'grid', placeItems: 'center', bgcolor: '#f1f5f9' }}>
        {isPdf && <PdfIcon color="error" fontSize="large" />}
        {!isPdf && loading && <CircularProgress size={20} />}
        {!isPdf && url && <Box component="img" src={url} alt="" sx={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
      </Box>
      <Typography variant="caption" sx={{ display: 'block', px: 1, py: 0.5 }} noWrap>
        {documentTypeLabel(document.doc_type)}
        {document.label ? ` · ${document.label}` : ''}
      </Typography>
    </Box>
  );
}

function Detail({ label, value }) {
  return (
    <Grid size={{ xs: 12, sm: 6 }}>
      <Typography variant="caption" color="text.secondary">
        {label}
      </Typography>
      <Typography variant="body2" sx={{ fontWeight: 500, wordBreak: 'break-word' }}>
        {value || '—'}
      </Typography>
    </Grid>
  );
}

function ReviewDialog({ applicationId, onClose }) {
  const { branches } = useBranch();
  const { data: app, isLoading } = useApiQuery('application', `/applications/${applicationId}`, {}, { enabled: Boolean(applicationId) });
  const [mode, setMode] = useState('view'); // view | approve | reject
  const [approval, setApproval] = useState({ branch_id: '', bed_id: '', check_in_date: today(), monthly_rent: '', security_deposit: '', notes: '' });
  const [reason, setReason] = useState('');
  const [viewing, setViewing] = useState(null);

  useEffect(() => {
    if (app) {
      setMode('view');
      setReason('');
      setApproval({
        branch_id: app.branch_id,
        bed_id: '',
        check_in_date: app.preferred_check_in_date && app.preferred_check_in_date > today() ? app.preferred_check_in_date : today(),
        monthly_rent: '',
        security_deposit: '',
        notes: '',
      });
    }
  }, [app]);

  const { data: beds = [] } = useApiQuery('beds-available', '/beds/available', { branch_id: approval.branch_id }, { enabled: mode === 'approve' && Boolean(approval.branch_id) });
  const selectedBed = beds.find((b) => b.id === approval.bed_id);

  const approve = useApiMutation(
    (payload) => api.post(`/applications/${applicationId}/approve`, payload),
    { invalidate: INVALIDATE, success: (d) => `${d.full_name} approved and onboarded`, onSuccess: onClose },
  );
  const reject = useApiMutation((payload) => api.post(`/applications/${applicationId}/reject`, payload), {
    invalidate: INVALIDATE,
    success: 'Application rejected',
    onSuccess: onClose,
  });

  const submitApproval = () => {
    const payload = { check_in_date: approval.check_in_date };
    if (approval.branch_id) payload.branch_id = approval.branch_id;
    if (approval.bed_id) payload.bed_id = approval.bed_id;
    if (approval.monthly_rent !== '') payload.monthly_rent = Number(approval.monthly_rent);
    if (approval.security_deposit !== '') payload.security_deposit = Number(approval.security_deposit);
    if (approval.notes) payload.notes = approval.notes;
    approve.mutate(payload);
  };

  const busy = approve.isPending || reject.isPending;
  const pending = app?.status === 'pending';
  const approveInvalid = !approval.check_in_date || (!approval.bed_id && approval.monthly_rent === '');

  return (
    <Dialog open={Boolean(applicationId)} onClose={busy ? undefined : onClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <Box sx={{ flex: 1 }}>
          {app?.full_name || 'Application'}
          {app && (
            <Typography variant="body2" color="text.secondary">
              @{app.username} · applied {formatDateTime(app.created_at)}
            </Typography>
          )}
        </Box>
        {app && <StatusChip value={app.status} size="medium" />}
      </DialogTitle>
      <DialogContent dividers>
        {isLoading || !app ? (
          <CircularProgress />
        ) : (
          <Stack spacing={2.5}>
            {app.status === 'rejected' && <Alert severity="error">Rejected by {app.reviewed_by_name} on {formatDate(app.reviewed_at)}: {app.review_notes}</Alert>}
            {app.status === 'approved' && <Alert severity="success">Approved by {app.reviewed_by_name} on {formatDate(app.reviewed_at)}.</Alert>}
            <Grid container spacing={2}>
              <Detail label="Email" value={app.email} />
              <Detail label="Phone" value={app.phone} />
              <Detail label="Branch applied for" value={app.branch_name} />
              <Detail label="Preferred move-in" value={formatDate(app.preferred_check_in_date)} />
              <Detail label="Gender" value={labelize(app.gender)} />
              <Detail label="Date of birth" value={formatDate(app.date_of_birth)} />
              <Detail label="Occupation" value={app.occupation} />
              <Detail label="Company / College" value={app.organization} />
              <Detail label="ID proof" value={app.id_proof_type ? `${app.id_proof_type} · ${app.id_proof_number || 'removed'}` : null} />
              <Detail label="Emergency contact" value={app.emergency_contact_name ? `${app.emergency_contact_name} · ${app.emergency_contact_phone || ''}` : null} />
              <Grid size={12}>
                <Typography variant="caption" color="text.secondary">
                  Permanent address
                </Typography>
                <Typography variant="body2">{app.permanent_address || '—'}</Typography>
              </Grid>
              {app.message && (
                <Grid size={12}>
                  <Alert severity="info" variant="outlined">
                    “{app.message}”
                  </Alert>
                </Grid>
              )}
            </Grid>

            <Box>
              <Typography variant="subtitle2" color="primary" sx={{ mb: 1 }}>
                ID documents
              </Typography>
              {app.documents.length > 0 && (
                <Stack direction="row" spacing={1.5} sx={{ flexWrap: 'wrap', rowGap: 1.5, mb: 1.5 }}>
                  {app.documents.map((doc) => (
                    <DocumentThumb key={doc.id} document={doc} onOpen={setViewing} />
                  ))}
                </Stack>
              )}
              <DocumentsPanel queryKey="application" documents={app.documents} staff allowUpload={false} />
            </Box>

            {pending && mode === 'approve' && (
              <>
                <Divider />
                <Typography variant="subtitle2" color="primary">
                  Approve & allocate
                </Typography>
                <Grid container spacing={2}>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField select label="Branch" value={approval.branch_id} onChange={(e) => setApproval({ ...approval, branch_id: e.target.value, bed_id: '' })}>
                      {branches.map((b) => (
                        <MenuItem key={b.id} value={b.id}>
                          {b.name}
                        </MenuItem>
                      ))}
                    </TextField>
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField select label="Bed" value={approval.bed_id} onChange={(e) => setApproval({ ...approval, bed_id: e.target.value })} helperText={beds.length ? `${beds.length} beds available` : 'No free beds — allocate later'}>
                      <MenuItem value="">
                        <em>Allocate later</em>
                      </MenuItem>
                      {beds.map((b) => (
                        <MenuItem key={b.id} value={b.id}>
                          {placeLabel(b)} · Bed {b.bed_label} · {formatCurrency(b.rent_per_bed)}
                        </MenuItem>
                      ))}
                    </TextField>
                  </Grid>
                  <Grid size={{ xs: 12, sm: 4 }}>
                    <TextField type="date" label="Check-in date" value={approval.check_in_date} onChange={(e) => setApproval({ ...approval, check_in_date: e.target.value })} slotProps={{ inputLabel: { shrink: true } }} required />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 4 }}>
                    <TextField
                      type="number"
                      label="Monthly rent (₹)"
                      value={approval.monthly_rent}
                      onChange={(e) => setApproval({ ...approval, monthly_rent: e.target.value })}
                      required={!approval.bed_id}
                      helperText={selectedBed ? `Defaults to ${formatCurrency(selectedBed.rent_per_bed)}` : 'Required without a bed'}
                      slotProps={{ htmlInput: { min: 0 } }}
                    />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 4 }}>
                    <TextField type="number" label="Security deposit (₹)" value={approval.security_deposit} onChange={(e) => setApproval({ ...approval, security_deposit: e.target.value })} slotProps={{ htmlInput: { min: 0 } }} />
                  </Grid>
                  <Grid size={12}>
                    <TextField label="Notes (optional)" value={approval.notes} onChange={(e) => setApproval({ ...approval, notes: e.target.value })} multiline minRows={2} />
                  </Grid>
                </Grid>
              </>
            )}

            {pending && mode === 'reject' && (
              <>
                <Divider />
                <TextField
                  label="Reason for rejection"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  multiline
                  minRows={2}
                  required
                  helperText="Shown to the applicant when they try to sign in. Their uploaded documents will be deleted."
                />
              </>
            )}
          </Stack>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>
          Close
        </Button>
        {pending && mode === 'view' && (
          <>
            <Button color="error" onClick={() => setMode('reject')}>
              Reject
            </Button>
            <Button variant="contained" onClick={() => setMode('approve')}>
              Approve
            </Button>
          </>
        )}
        {pending && mode === 'approve' && (
          <Button variant="contained" onClick={submitApproval} disabled={busy || approveInvalid}>
            {approve.isPending ? 'Approving…' : 'Approve & onboard'}
          </Button>
        )}
        {pending && mode === 'reject' && (
          <Button variant="contained" color="error" onClick={() => reject.mutate({ reason })} disabled={busy || reason.trim().length < 3}>
            {reject.isPending ? 'Rejecting…' : 'Reject application'}
          </Button>
        )}
      </DialogActions>
      <DocumentViewer document={viewing} onClose={() => setViewing(null)} />
    </Dialog>
  );
}

export default function Applications() {
  const { branchId } = useBranch();
  const [status, setStatus] = useState('pending');
  const [search, setSearch] = useState('');
  const [pagination, setPagination] = useState({ page: 0, pageSize: 20 });
  const [reviewing, setReviewing] = useState(null);

  const { data, isFetching } = useApiQuery('applications', '/applications', {
    page: pagination.page + 1,
    size: pagination.pageSize,
    branch_id: branchId,
    status,
    search,
  });

  const columns = [
    {
      field: 'full_name',
      headerName: 'Applicant',
      flex: 1.4,
      minWidth: 200,
      renderCell: ({ row }) => (
        <Box sx={{ lineHeight: 1.3, py: 1 }}>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {row.full_name}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            @{row.username} · {row.phone}
          </Typography>
        </Box>
      ),
    },
    { field: 'branch_name', headerName: 'Branch', flex: 1, minWidth: 140 },
    { field: 'occupation', headerName: 'Occupation', minWidth: 130, valueFormatter: (v) => v || '—' },
    { field: 'preferred_check_in_date', headerName: 'Move-in', minWidth: 120, valueFormatter: (v) => formatDate(v) },
    { field: 'created_at', headerName: 'Applied', minWidth: 160, valueFormatter: (v) => formatDateTime(v) },
    { field: 'status', headerName: 'Status', minWidth: 120, renderCell: ({ value }) => <StatusChip value={value} /> },
    {
      field: 'actions',
      headerName: '',
      width: 110,
      sortable: false,
      renderCell: ({ row }) => (
        <Button size="small" variant={row.status === 'pending' ? 'contained' : 'text'} onClick={() => setReviewing(row.id)}>
          {row.status === 'pending' ? 'Review' : 'View'}
        </Button>
      ),
    },
  ];

  return (
    <>
      <PageHeader title="Tenant applications" subtitle="Self-registered tenants waiting for verification and approval" />
      <Card>
        <Tabs
          value={status}
          onChange={(_, value) => {
            setStatus(value);
            setPagination((p) => ({ ...p, page: 0 }));
          }}
          sx={{ px: 2, borderBottom: '1px solid #e5e7eb' }}
        >
          <Tab value="pending" label="Pending" />
          <Tab value="approved" label="Approved" />
          <Tab value="rejected" label="Rejected" />
          <Tab value="" label="All" />
        </Tabs>
        <Box sx={{ p: 2 }}>
          <TextField
            placeholder="Search name, username, phone or email"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPagination((p) => ({ ...p, page: 0 }));
            }}
            sx={{ maxWidth: 380 }}
          />
        </Box>
        <DataGrid
          autoHeight
          rows={data?.items || []}
          columns={columns}
          rowCount={data?.total || 0}
          loading={isFetching}
          paginationMode="server"
          paginationModel={pagination}
          onPaginationModelChange={setPagination}
          pageSizeOptions={[10, 20, 50]}
          getRowHeight={() => 'auto'}
          disableRowSelectionOnClick
          disableColumnMenu
          localeText={{ noRowsLabel: status === 'pending' ? 'No applications waiting for review' : 'No applications' }}
          sx={{ border: 0 }}
        />
      </Card>
      <ReviewDialog applicationId={reviewing} onClose={() => setReviewing(null)} />
    </>
  );
}
