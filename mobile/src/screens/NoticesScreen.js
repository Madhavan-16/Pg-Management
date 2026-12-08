import { Alert, View } from 'react-native';
import { FAB } from 'react-native-paper';
import api, { errorMessage } from '../api/client';
import useFetch from '../api/useFetch';
import { useAuth } from '../context/AuthContext';
import { EmptyState, ErrorState, Loading, Screen } from '../components/ui';
import NoticeItem from '../components/NoticeItem';

export default function NoticesScreen({ navigation }) {
  const { isStaff } = useAuth();
  const { data, loading, error, refreshing, refresh, reload } = useFetch('/notices');
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorState message={error} />;

  const confirmDelete = (notice) =>
    Alert.alert('Delete notice?', notice.title, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.delete(`/notices/${notice.id}`);
            reload();
          } catch (err) {
            Alert.alert('Error', errorMessage(err));
          }
        },
      },
    ]);

  return (
    <View style={{ flex: 1 }}>
      <Screen refreshing={refreshing} onRefresh={refresh}>
        {!data.length && <EmptyState icon="bullhorn-outline" title="No notices" />}
        {data.map((n) => (
          <NoticeItem key={n.id} notice={n} onLongPress={isStaff ? () => confirmDelete(n) : undefined} />
        ))}
      </Screen>
      {isStaff && <FAB icon="bullhorn" label="Publish" style={{ position: 'absolute', right: 16, bottom: 16 }} onPress={() => navigation.navigate('NewNotice')} />}
    </View>
  );
}
