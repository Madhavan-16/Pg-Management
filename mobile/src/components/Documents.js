import { useEffect, useState } from 'react';
import { Alert, Image, Modal, Pressable, StyleSheet, View } from 'react-native';
import { ActivityIndicator, Button, Card, Chip, Icon, IconButton, Text, TextInput } from 'react-native-paper';
import api, { API_URL, errorMessage, tokenStore } from '../api/client';
import { appendFile, multipartConfig, pickDocument } from '../utils/files';
import { DOCUMENT_TYPES, documentTypeLabel, formatBytes, formatDate } from '../utils/format';
import { ChipSelect, styles as ui } from './ui';
import { theme } from '../theme';

/** Image source that streams the decrypted document with the bearer token (never a public URL). */
export function useDocumentSource(documentId) {
  const [source, setSource] = useState(null);
  useEffect(() => {
    let active = true;
    (async () => {
      // A cheap authenticated call refreshes an expired access token before the image request.
      await api.get('/auth/me').catch(() => null);
      const { access } = await tokenStore.get();
      if (active && access) {
        setSource({ uri: `${API_URL}/documents/${documentId}/file`, headers: { Authorization: `Bearer ${access}` }, cache: 'reload' });
      }
    })();
    return () => {
      active = false;
    };
  }, [documentId]);
  return source;
}

function DocumentImage({ documentId, style, resizeMode = 'contain' }) {
  const source = useDocumentSource(documentId);
  const [loading, setLoading] = useState(true);
  return (
    <View style={[style, { alignItems: 'center', justifyContent: 'center' }]}>
      {source && <Image source={source} style={StyleSheet.absoluteFill} resizeMode={resizeMode} onLoadEnd={() => setLoading(false)} />}
      {loading && <ActivityIndicator />}
    </View>
  );
}

export function DocumentThumbnail({ document, onPress, size = 96 }) {
  const isPdf = document.content_type === 'application/pdf';
  return (
    <Pressable onPress={() => onPress?.(document)} style={[local.thumb, { width: size, height: size }]}>
      {isPdf ? <Icon source="file-pdf-box" size={40} color={theme.colors.error} /> : <DocumentImage documentId={document.id} style={{ width: size, height: size }} resizeMode="cover" />}
    </Pressable>
  );
}

export function DocumentViewerModal({ document, onClose }) {
  const isPdf = document?.content_type === 'application/pdf';
  return (
    <Modal visible={Boolean(document)} animationType="slide" onRequestClose={onClose} transparent>
      <View style={local.modalBackdrop}>
        <View style={local.modalHeader}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: '#fff', fontWeight: '700' }}>
              {document ? `${documentTypeLabel(document.doc_type)}${document.label ? ` · ${document.label}` : ''}` : ''}
            </Text>
            {document?.document_number_masked ? <Text style={{ color: '#cbd5e1' }}>{document.document_number_masked}</Text> : null}
          </View>
          <IconButton icon="close" iconColor="#fff" onPress={onClose} />
        </View>
        {document && !isPdf && <DocumentImage documentId={document.id} style={{ flex: 1 }} />}
        {document && isPdf && (
          <View style={[ui.center, { flex: 1 }]}>
            <Icon source="file-pdf-box" size={64} color="#fff" />
            <Text style={{ color: '#fff', textAlign: 'center', marginTop: 8 }}>PDF documents can be viewed in the web portal.</Text>
          </View>
        )}
        <Text style={local.modalFooter}>Encrypted at rest · this view is recorded in the access log</Text>
      </View>
    </Modal>
  );
}

export function DocumentList({ documents, staff = false, canDelete = true, onChanged }) {
  const [viewing, setViewing] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const run = async (id, request, message) => {
    setBusyId(id);
    try {
      await request();
      onChanged?.();
    } catch (err) {
      Alert.alert(message, errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const confirmDelete = (doc) =>
    Alert.alert('Delete document?', 'The encrypted file will be permanently removed.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => run(doc.id, () => api.delete(`/documents/${doc.id}`), 'Could not delete') },
    ]);

  if (!documents?.length) {
    return <Text style={{ color: '#6b7280', marginBottom: 8 }}>No ID documents uploaded yet.</Text>;
  }

  return (
    <View>
      {documents.map((doc) => (
        <Card key={doc.id} style={ui.card} mode="contained">
          <Card.Content style={ui.row}>
            <DocumentThumbnail document={doc} onPress={setViewing} size={64} />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={{ fontWeight: '600' }}>
                {documentTypeLabel(doc.doc_type)}
                {doc.label ? ` · ${doc.label}` : ''}
              </Text>
              <Text variant="bodySmall" style={{ color: '#6b7280' }}>
                {[doc.document_number_masked, formatBytes(doc.size_bytes), formatDate(doc.created_at)].filter(Boolean).join(' · ')}
              </Text>
              <Chip compact icon={doc.is_verified ? 'check-decagram' : 'clock-outline'} style={{ alignSelf: 'flex-start', marginTop: 4, backgroundColor: doc.is_verified ? '#dcfce7' : '#f3f4f6' }} textStyle={{ fontSize: 12 }}>
                {doc.is_verified ? 'Verified' : 'Not verified'}
              </Chip>
            </View>
            {busyId === doc.id ? (
              <ActivityIndicator style={{ margin: 12 }} />
            ) : (
              <View>
                {staff && (
                  <IconButton
                    icon={doc.is_verified ? 'check-decagram' : 'check-decagram-outline'}
                    iconColor={doc.is_verified ? '#16a34a' : undefined}
                    onPress={() => run(doc.id, () => api.patch(`/documents/${doc.id}/verify`, { verified: !doc.is_verified }), 'Could not update')}
                  />
                )}
                {canDelete && (staff || !doc.is_verified) && <IconButton icon="delete-outline" iconColor={theme.colors.error} onPress={() => confirmDelete(doc)} />}
              </View>
            )}
          </Card.Content>
        </Card>
      ))}
      <DocumentViewerModal document={viewing} onClose={() => setViewing(null)} />
    </View>
  );
}

export function SourceButtons({ onPick, disabled }) {
  const choose = async (source) => {
    const file = await pickDocument(source);
    if (file) onPick(file);
  };
  return (
    <View style={[ui.row, { flexWrap: 'wrap', gap: 8 }]}>
      <Button mode="outlined" icon="camera" onPress={() => choose('camera')} disabled={disabled}>
        Camera
      </Button>
      <Button mode="outlined" icon="image" onPress={() => choose('library')} disabled={disabled}>
        Gallery
      </Button>
      <Button mode="outlined" icon="file-document-outline" onPress={() => choose('files')} disabled={disabled}>
        Files
      </Button>
    </View>
  );
}

export function DocumentUploader({ uploadUrl, onUploaded }) {
  const [docType, setDocType] = useState('aadhaar');
  const [number, setNumber] = useState('');
  const [label, setLabel] = useState('');
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);

  const upload = async () => {
    setUploading(true);
    try {
      const form = new FormData();
      form.append('doc_type', docType);
      if (number.trim()) form.append('document_number', number.trim());
      if (label.trim()) form.append('label', label.trim());
      appendFile(form, 'file', file);
      await api.post(uploadUrl, form, multipartConfig);
      setFile(null);
      setNumber('');
      setLabel('');
      onUploaded?.();
      Alert.alert('Uploaded', 'Your document was uploaded securely.');
    } catch (err) {
      Alert.alert('Upload failed', errorMessage(err));
    } finally {
      setUploading(false);
    }
  };

  return (
    <Card style={ui.card} mode="contained">
      <Card.Content>
        <ChipSelect label="Document type" options={DOCUMENT_TYPES} value={docType} onChange={setDocType} format={documentTypeLabel} />
        <TextInput label="Document number (optional)" value={number} onChangeText={setNumber} mode="outlined" autoCapitalize="characters" style={{ marginBottom: 8 }} />
        <TextInput label="Label (optional, e.g. Front side)" value={label} onChangeText={setLabel} mode="outlined" style={{ marginBottom: 12 }} />
        <SourceButtons onPick={setFile} disabled={uploading} />
        {file && (
          <View style={[ui.row, { marginTop: 12 }]}>
            {file.type.startsWith('image/') ? <Image source={{ uri: file.uri }} style={local.preview} /> : <Icon source="file-pdf-box" size={48} color={theme.colors.error} />}
            <Text style={{ flex: 1, marginLeft: 12 }} numberOfLines={2}>
              {file.name}
              {file.size ? ` · ${formatBytes(file.size)}` : ''}
            </Text>
            <IconButton icon="close" onPress={() => setFile(null)} />
          </View>
        )}
        <Button mode="contained" icon="upload" onPress={upload} loading={uploading} disabled={!file || uploading} style={{ marginTop: 12 }}>
          Upload securely
        </Button>
      </Card.Content>
    </Card>
  );
}

const local = StyleSheet.create({
  thumb: { borderRadius: 10, overflow: 'hidden', backgroundColor: '#f1f5f9', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#e5e7eb' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.96)', paddingTop: 48, paddingBottom: 24 },
  modalHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, marginBottom: 8 },
  modalFooter: { color: '#94a3b8', textAlign: 'center', fontSize: 12, marginTop: 8 },
  preview: { width: 56, height: 56, borderRadius: 8 },
});
