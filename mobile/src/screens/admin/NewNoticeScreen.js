import { useState } from 'react';
import { Alert, View } from 'react-native';
import { Button, Switch, Text, TextInput } from 'react-native-paper';
import api, { errorMessage } from '../../api/client';
import useFetch from '../../api/useFetch';
import { useAuth } from '../../context/AuthContext';
import { ChipSelect, Screen, styles } from '../../components/ui';
import { ENUMS } from '../../utils/format';

export default function NewNoticeScreen({ navigation }) {
  const { user } = useAuth();
  const { data: branches = [] } = useFetch('/branches');
  const isAdmin = user.role === 'admin';
  const [branch, setBranch] = useState(isAdmin ? 'all' : String(user.branch_id));
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState('general');
  const [priority, setPriority] = useState('normal');
  const [pinned, setPinned] = useState(false);
  const [saving, setSaving] = useState(false);

  const branchOptions = [...(isAdmin ? ['all'] : []), ...(branches || []).map((b) => String(b.id))];
  const branchName = (id) => (id === 'all' ? 'All branches' : branches?.find((b) => String(b.id) === id)?.name || id);

  const publish = async () => {
    if (title.trim().length < 3 || content.trim().length < 3) {
      Alert.alert('Missing details', 'Add a title and message.');
      return;
    }
    setSaving(true);
    try {
      await api.post('/notices', {
        branch_id: branch === 'all' ? null : Number(branch),
        title: title.trim(),
        content: content.trim(),
        category,
        priority,
        is_pinned: pinned,
        send_push: true,
      });
      navigation.goBack();
    } catch (err) {
      Alert.alert('Could not publish', errorMessage(err));
      setSaving(false);
    }
  };

  return (
    <Screen>
      <Text variant="labelLarge" style={{ marginBottom: 6 }}>
        Audience
      </Text>
      <View style={[styles.chipWrap, { marginBottom: 12 }]}>
        {branchOptions.map((id) => (
          <Button key={id} compact mode={branch === id ? 'contained' : 'outlined'} style={{ marginRight: 6, marginBottom: 6 }} onPress={() => setBranch(id)}>
            {branchName(id)}
          </Button>
        ))}
      </View>
      <TextInput label="Title" value={title} onChangeText={setTitle} mode="outlined" style={{ marginBottom: 12 }} />
      <TextInput label="Message" value={content} onChangeText={setContent} mode="outlined" multiline style={{ marginBottom: 12, minHeight: 120 }} />
      <ChipSelect label="Category" options={ENUMS.noticeCategories} value={category} onChange={setCategory} />
      <ChipSelect label="Priority" options={ENUMS.noticePriorities} value={priority} onChange={setPriority} />
      <View style={[styles.row, { marginBottom: 16 }]}>
        <Text style={{ flex: 1 }}>Pin to top</Text>
        <Switch value={pinned} onValueChange={setPinned} />
      </View>
      <Button mode="contained" icon="send" onPress={publish} loading={saving} disabled={saving} contentStyle={{ paddingVertical: 6 }}>
        Publish & notify tenants
      </Button>
    </Screen>
  );
}
