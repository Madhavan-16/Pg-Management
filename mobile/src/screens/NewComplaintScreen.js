import { useState } from 'react';
import { Alert } from 'react-native';
import { Button, TextInput } from 'react-native-paper';
import api, { errorMessage } from '../api/client';
import { ChipSelect, Screen } from '../components/ui';
import { ENUMS } from '../utils/format';

export default function NewComplaintScreen({ navigation }) {
  const [category, setCategory] = useState('other');
  const [priority, setPriority] = useState('medium');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (title.trim().length < 3 || description.trim().length < 5) {
      Alert.alert('Missing details', 'Please add a short title and describe the issue.');
      return;
    }
    setSaving(true);
    try {
      await api.post('/complaints', { category, priority, title: title.trim(), description: description.trim() });
      navigation.goBack();
    } catch (err) {
      Alert.alert('Could not submit', errorMessage(err));
      setSaving(false);
    }
  };

  return (
    <Screen>
      <ChipSelect label="Category" options={ENUMS.complaintCategories} value={category} onChange={setCategory} />
      <ChipSelect label="Priority" options={ENUMS.complaintPriorities} value={priority} onChange={setPriority} />
      <TextInput label="Title" value={title} onChangeText={setTitle} mode="outlined" maxLength={200} style={{ marginBottom: 12 }} />
      <TextInput label="Describe the issue" value={description} onChangeText={setDescription} mode="outlined" multiline numberOfLines={5} style={{ marginBottom: 16, minHeight: 120 }} />
      <Button mode="contained" onPress={submit} loading={saving} disabled={saving} contentStyle={{ paddingVertical: 6 }}>
        Submit complaint
      </Button>
    </Screen>
  );
}
