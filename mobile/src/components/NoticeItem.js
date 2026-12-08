import { View } from 'react-native';
import { Card, Icon, Text } from 'react-native-paper';
import { StatusChip, styles } from './ui';
import { STATUS_COLORS } from '../theme';
import { formatDate, labelize } from '../utils/format';

export default function NoticeItem({ notice, onLongPress }) {
  const accent = STATUS_COLORS[notice.priority] && notice.priority !== 'normal' ? STATUS_COLORS[notice.priority] : '#4f46e5';
  return (
    <Card style={[styles.card, { borderLeftWidth: 4, borderLeftColor: accent }]} mode="contained" onLongPress={onLongPress}>
      <Card.Content>
        <View style={[styles.row, { marginBottom: 4 }]}>
          {notice.is_pinned && <Icon source="pin" size={16} color="#4f46e5" />}
          <Text variant="titleSmall" style={{ fontWeight: '700', flex: 1, marginLeft: notice.is_pinned ? 4 : 0 }}>
            {notice.title}
          </Text>
          {notice.priority !== 'normal' && <StatusChip value={notice.priority} />}
        </View>
        <Text>{notice.content}</Text>
        <Text variant="bodySmall" style={{ color: '#6b7280', marginTop: 8 }}>
          {labelize(notice.category)} · {notice.branch_name} · {formatDate(notice.created_at)}
        </Text>
      </Card.Content>
    </Card>
  );
}
