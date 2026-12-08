import { Card, CardContent } from '@mui/material';
import PageHeader from '../../components/PageHeader';
import DocumentsPanel from '../../components/DocumentsPanel';

export default function MyDocuments() {
  return (
    <>
      <PageHeader title="My documents" subtitle="ID proofs shared with your PG for verification" />
      <Card>
        <CardContent>
          <DocumentsPanel queryKey="my-documents" listUrl="/me/documents" uploadUrl="/me/documents" />
        </CardContent>
      </Card>
    </>
  );
}
