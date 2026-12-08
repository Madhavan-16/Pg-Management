import { useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  List,
  ListItem,
  ListItemText,
  MenuItem,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import UploadIcon from '@mui/icons-material/UploadFileOutlined';
import VisibilityIcon from '@mui/icons-material/VisibilityOutlined';
import VerifiedIcon from '@mui/icons-material/VerifiedOutlined';
import DeleteIcon from '@mui/icons-material/DeleteOutlined';
import HistoryIcon from '@mui/icons-material/HistoryOutlined';
import PdfIcon from '@mui/icons-material/PictureAsPdfOutlined';
import ImageIcon from '@mui/icons-material/ImageOutlined';
import LockIcon from '@mui/icons-material/LockOutlined';
import api from '../api/client';
import { useApiMutation, useApiQuery } from '../api/hooks';
import DocumentViewer from './DocumentViewer';
import ConfirmDialog from './ConfirmDialog';
import {
  ACCEPTED_DOCUMENT_TYPES,
  DOCUMENT_TYPES,
  MAX_UPLOAD_MB,
  documentTypeLabel,
  formatBytes,
  formatDate,
  formatDateTime,
  labelize,
} from '../utils/format';

function UploadDialog({ open, onClose, uploadUrl, invalidate }) {
  const [form, setForm] = useState({ doc_type: 'aadhaar', label: '', document_number: '' });
  const [file, setFile] = useState(null);
  const [error, setError] = useState('');
  const inputRef = useRef(null);

  const upload = useApiMutation(
    () => {
      const body = new FormData();
      Object.entries(form).forEach(([key, value]) => value && body.append(key, value));
      body.append('file', file);
      return api.post(uploadUrl, body, { timeout: 60000 });
    },
    {
      invalidate,
      success: 'Document uploaded securely',
      onSuccess: () => {
        setFile(null);
        setForm({ doc_type: 'aadhaar', label: '', document_number: '' });
        onClose();
      },
    },
  );

  const pickFile = (selected) => {
    setError('');
    if (!selected) return;
    if (selected.size > MAX_UPLOAD_MB * 1024 * 1024) {
      setError(`File must be ${MAX_UPLOAD_MB} MB or smaller`);
      return;
    }
    setFile(selected);
  };

  return (
    <Dialog open={open} onClose={upload.isPending ? undefined : onClose} maxWidth="xs" fullWidth>
      <DialogTitle>Upload ID document</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          <TextField select label="Document type" value={form.doc_type} onChange={(e) => setForm({ ...form, doc_type: e.target.value })}>
            {DOCUMENT_TYPES.map((t) => (
              <MenuItem key={t.value} value={t.value}>
                {t.label}
              </MenuItem>
            ))}
          </TextField>
          <TextField label="Document number (optional)" value={form.document_number} onChange={(e) => setForm({ ...form, document_number: e.target.value })} helperText="Stored encrypted; only the last 4 digits are shown" />
          <TextField label="Label (optional)" placeholder="e.g. Front side" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} />
          <input ref={inputRef} type="file" hidden accept={ACCEPTED_DOCUMENT_TYPES} onChange={(e) => pickFile(e.target.files?.[0])} />
          <Button variant="outlined" startIcon={<UploadIcon />} onClick={() => inputRef.current?.click()}>
            {file ? 'Change file' : 'Choose file'}
          </Button>
          {file && (
            <Typography variant="body2" color="text.secondary">
              {file.name} · {formatBytes(file.size)}
            </Typography>
          )}
          {error && <Alert severity="error">{error}</Alert>}
          <Typography variant="caption" color="text.secondary">
            JPEG, PNG, WEBP or PDF up to {MAX_UPLOAD_MB} MB. Photos are re-encoded to remove location metadata.
          </Typography>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={upload.isPending}>
          Cancel
        </Button>
        <Button variant="contained" disabled={!file || upload.isPending} onClick={() => upload.mutate()}>
          {upload.isPending ? 'Uploading…' : 'Upload'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function AccessLogDialog({ document, onClose }) {
  const { data = [], isLoading } = useApiQuery('document-log', `/documents/${document?.id}/access-log`, {}, { enabled: Boolean(document) });
  return (
    <Dialog open={Boolean(document)} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>Access history</DialogTitle>
      <DialogContent dividers>
        {isLoading ? (
          <CircularProgress />
        ) : (
          <List dense>
            {data.map((entry) => (
              <ListItem key={entry.id} divider>
                <ListItemText
                  primary={`${labelize(entry.action)} · ${entry.actor_name}`}
                  secondary={`${formatDateTime(entry.created_at)}${entry.ip_address ? ` · ${entry.ip_address}` : ''}${entry.description ? ` · ${entry.description}` : ''}`}
                />
              </ListItem>
            ))}
          </List>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  );
}

/**
 * Lists identity documents with view / upload / verify / delete actions.
 * `staff` enables verification and the access log.
 */
export default function DocumentsPanel({ queryKey, listUrl, uploadUrl, staff = false, allowUpload = true, documents: provided, extraInvalidate = [] }) {
  const { data: fetched = [], isLoading } = useApiQuery(queryKey, listUrl, {}, { enabled: !provided && Boolean(listUrl) });
  const documents = provided || fetched;
  const [viewing, setViewing] = useState(null);
  const [logFor, setLogFor] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const invalidate = [queryKey, ...extraInvalidate];

  const verify = useApiMutation(({ id, verified }) => api.patch(`/documents/${id}/verify`, { verified }), {
    invalidate,
    success: (d) => (d.is_verified ? 'Marked as verified' : 'Verification removed'),
  });
  const remove = useApiMutation((id) => api.delete(`/documents/${id}`), {
    invalidate,
    success: 'Document deleted',
    onSuccess: () => setDeleting(null),
  });

  return (
    <Box>
      <Stack direction="row" sx={{ alignItems: 'center', mb: 1.5 }}>
        <Typography variant="body2" color="text.secondary" sx={{ flex: 1, display: 'flex', alignItems: 'center', gap: 0.5 }}>
          <LockIcon sx={{ fontSize: 16 }} /> Documents are encrypted and every access is logged.
        </Typography>
        {allowUpload && uploadUrl && (
          <Button size="small" variant="contained" startIcon={<UploadIcon />} onClick={() => setUploadOpen(true)}>
            Upload
          </Button>
        )}
      </Stack>
      {isLoading && <CircularProgress size={24} />}
      {!isLoading && documents.length === 0 && (
        <Alert severity="info" variant="outlined">
          No ID documents uploaded yet.
        </Alert>
      )}
      <Stack spacing={1}>
        {documents.map((doc) => (
          <Card key={doc.id} variant="outlined" sx={{ p: 1.5, display: 'flex', alignItems: 'center', gap: 1.5 }}>
            {doc.content_type === 'application/pdf' ? <PdfIcon color="error" /> : <ImageIcon color="primary" />}
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
                <Typography variant="subtitle2">
                  {documentTypeLabel(doc.doc_type)}
                  {doc.label ? ` · ${doc.label}` : ''}
                </Typography>
                {doc.is_verified ? <Chip size="small" color="success" icon={<VerifiedIcon />} label="Verified" /> : <Chip size="small" variant="outlined" label="Not verified" />}
              </Stack>
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                {[doc.document_number_masked, formatBytes(doc.size_bytes), `Uploaded ${formatDate(doc.created_at)}${doc.uploaded_by_name ? ` by ${doc.uploaded_by_name}` : ''}`]
                  .filter(Boolean)
                  .join(' · ')}
              </Typography>
            </Box>
            <Tooltip title="View">
              <IconButton onClick={() => setViewing(doc)}>
                <VisibilityIcon />
              </IconButton>
            </Tooltip>
            {staff && (
              <>
                <Tooltip title={doc.is_verified ? 'Remove verification' : 'Mark verified'}>
                  <IconButton color={doc.is_verified ? 'success' : 'default'} onClick={() => verify.mutate({ id: doc.id, verified: !doc.is_verified })}>
                    <VerifiedIcon />
                  </IconButton>
                </Tooltip>
                <Tooltip title="Access history">
                  <IconButton onClick={() => setLogFor(doc)}>
                    <HistoryIcon />
                  </IconButton>
                </Tooltip>
              </>
            )}
            {(staff || !doc.is_verified) && allowUpload && (
              <Tooltip title="Delete">
                <IconButton color="error" onClick={() => setDeleting(doc)}>
                  <DeleteIcon />
                </IconButton>
              </Tooltip>
            )}
          </Card>
        ))}
      </Stack>

      <DocumentViewer document={viewing} onClose={() => setViewing(null)} />
      {staff && <AccessLogDialog document={logFor} onClose={() => setLogFor(null)} />}
      {uploadUrl && <UploadDialog open={uploadOpen} onClose={() => setUploadOpen(false)} uploadUrl={uploadUrl} invalidate={invalidate} />}
      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete document?"
        message="The encrypted file will be permanently removed. This is recorded in the audit log."
        confirmLabel="Delete"
        loading={remove.isPending}
        onConfirm={() => remove.mutate(deleting.id)}
        onClose={() => setDeleting(null)}
      />
    </Box>
  );
}
