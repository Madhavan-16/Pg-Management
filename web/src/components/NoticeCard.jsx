import { Card, CardContent, Chip, IconButton, Stack, Typography } from '@mui/material';
import PushPinIcon from '@mui/icons-material/PushPin';
import EditIcon from '@mui/icons-material/EditOutlined';
import DeleteIcon from '@mui/icons-material/DeleteOutlined';
import StatusChip from './StatusChip';
import { formatDate, labelize } from '../utils/format';

export default function NoticeCard({ notice, onEdit, onDelete }) {
  return (
    <Card sx={{ borderLeft: 4, borderLeftColor: notice.priority === 'urgent' ? 'error.main' : notice.priority === 'important' ? 'warning.main' : 'primary.main' }}>
      <CardContent>
        <Stack direction="row" spacing={1} sx={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
            {notice.is_pinned && <PushPinIcon fontSize="small" color="primary" />}
            <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
              {notice.title}
            </Typography>
            {notice.priority !== 'normal' && <StatusChip value={notice.priority} />}
            <Chip size="small" variant="outlined" label={labelize(notice.category)} />
          </Stack>
          {(onEdit || onDelete) && (
            <Stack direction="row">
              {onEdit && (
                <IconButton size="small" onClick={() => onEdit(notice)}>
                  <EditIcon fontSize="small" />
                </IconButton>
              )}
              {onDelete && (
                <IconButton size="small" color="error" onClick={() => onDelete(notice)}>
                  <DeleteIcon fontSize="small" />
                </IconButton>
              )}
            </Stack>
          )}
        </Stack>
        <Typography variant="body2" sx={{ mt: 1, whiteSpace: 'pre-wrap' }}>
          {notice.content}
        </Typography>
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1.5 }}>
          {notice.branch_name} · {formatDate(notice.created_at)}
          {notice.published_by_name ? ` · by ${notice.published_by_name}` : ''}
          {notice.expires_at ? ` · expires ${formatDate(notice.expires_at)}` : ''}
        </Typography>
      </CardContent>
    </Card>
  );
}
