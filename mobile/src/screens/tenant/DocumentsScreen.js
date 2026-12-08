import { Text } from 'react-native-paper';
import useFetch from '../../api/useFetch';
import { ErrorState, Loading, Screen, SectionTitle } from '../../components/ui';
import { DocumentList, DocumentUploader } from '../../components/Documents';

export default function DocumentsScreen() {
  const { data, loading, error, refreshing, refresh, reload } = useFetch('/me/documents');
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorState message={error} />;

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <Text style={{ color: '#6b7280' }}>ID proofs shared with your PG. Documents are encrypted and every access is logged.</Text>
      <SectionTitle>Uploaded documents</SectionTitle>
      <DocumentList documents={data} onChanged={reload} />
      <SectionTitle>Add a document</SectionTitle>
      <DocumentUploader uploadUrl="/me/documents" onUploaded={reload} />
    </Screen>
  );
}
