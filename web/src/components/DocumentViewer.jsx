import { useEffect, useState } from 'react';
import { Alert, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from '@mui/material';
import LockIcon from '@mui/icons-material/LockOutlined';
import { errorMessage, fetchBlob } from '../api/client';
import { documentTypeLabel } from '../utils/format';

/** Loads a document through the authenticated API into a short-lived object URL. */
export function useDocumentUrl(documentId, enabled = true) {
  const [state, setState] = useState({ url: null, error: '', loading: false });

  useEffect(() => {
    if (!documentId || !enabled) return undefined;
    let url = null;
    let cancelled = false;
    setState({ url: null, error: '', loading: true });
    fetchBlob(`/documents/${documentId}/file`)
      .then((blob) => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setState({ url, error: '', loading: false });
      })
      .catch((err) => !cancelled && setState({ url: null, error: errorMessage(err, 'Could not load document'), loading: false }));
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [documentId, enabled]);

  return state;
}

export default function DocumentViewer({ document, onClose }) {
  const { url, error, loading } = useDocumentUrl(document?.id, Boolean(document));
  const isPdf = document?.content_type === 'application/pdf';

  return (
    <Dialog open={Boolean(document)} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>
        {document ? `${documentTypeLabel(document.doc_type)}${document.label ? ` · ${document.label}` : ''}` : ''}
        {document?.document_number_masked && (
          <Typography variant="body2" color="text.secondary">
            {document.document_number_masked}
          </Typography>
        )}
      </DialogTitle>
      <DialogContent dividers sx={{ minHeight: 320, display: 'grid', placeItems: 'center', bgcolor: '#f8fafc' }}>
        {loading && <CircularProgress />}
        {error && <Alert severity="error">{error}</Alert>}
        {url && !isPdf && (
          <Box component="img" src={url} alt="Identity document" sx={{ maxWidth: '100%', maxHeight: '70vh', borderRadius: 1, boxShadow: 1 }} />
        )}
        {url && isPdf && <Box component="iframe" src={url} title="Identity document" sx={{ width: '100%', height: '70vh', border: 0 }} />}
      </DialogContent>
      <DialogActions sx={{ justifyContent: 'space-between' }}>
        <Typography variant="caption" color="text.secondary" sx={{ display: 'flex', alignItems: 'center', gap: 0.5, pl: 1 }}>
          <LockIcon sx={{ fontSize: 16 }} /> Encrypted at rest · this view is recorded in the access log
        </Typography>
        <Box>
          {url && (
            <Button component="a" href={url} download={document?.original_filename}>
              Download
            </Button>
          )}
          <Button onClick={onClose}>Close</Button>
        </Box>
      </DialogActions>
    </Dialog>
  );
}
