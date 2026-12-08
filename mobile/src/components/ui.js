import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { ActivityIndicator, Card, Chip, Icon, Text } from 'react-native-paper';
import { STATUS_COLORS, theme } from '../theme';
import { labelize } from '../utils/format';

export function Screen({ children, refreshing, onRefresh, contentStyle }) {
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, contentStyle]}
      refreshControl={onRefresh ? <RefreshControl refreshing={Boolean(refreshing)} onRefresh={onRefresh} /> : undefined}
    >
      {children}
    </ScrollView>
  );
}

export function Loading() {
  return (
    <View style={styles.center}>
      <ActivityIndicator size="large" />
    </View>
  );
}

export function ErrorState({ message }) {
  return (
    <View style={styles.center}>
      <Icon source="wifi-off" size={40} color={theme.colors.error} />
      <Text style={{ marginTop: 8, textAlign: 'center' }}>{message}</Text>
    </View>
  );
}

export function EmptyState({ icon = 'inbox-outline', title, message }) {
  return (
    <View style={[styles.center, { paddingVertical: 48 }]}>
      <Icon source={icon} size={44} color="#9ca3af" />
      <Text variant="titleMedium" style={{ marginTop: 8, color: '#6b7280' }}>
        {title}
      </Text>
      {message ? <Text style={{ color: '#9ca3af', textAlign: 'center' }}>{message}</Text> : null}
    </View>
  );
}

export function StatusChip({ value, compact = true }) {
  if (!value) return null;
  const color = STATUS_COLORS[value] || '#6b7280';
  return (
    <Chip compact={compact} style={{ backgroundColor: `${color}1a`, alignSelf: 'flex-start' }} textStyle={{ color, fontSize: 12, marginVertical: 0 }}>
      {labelize(value)}
    </Chip>
  );
}

export function StatCard({ label, value, caption, icon, color = theme.colors.primary }) {
  return (
    <Card style={styles.statCard} mode="contained">
      <Card.Content>
        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text variant="labelMedium" style={{ color: '#6b7280' }}>
              {label}
            </Text>
            <Text variant="titleLarge" style={{ fontWeight: '700', marginTop: 2 }}>
              {value}
            </Text>
            {caption ? (
              <Text variant="bodySmall" style={{ color: '#6b7280' }}>
                {caption}
              </Text>
            ) : null}
          </View>
          {icon ? (
            <View style={[styles.iconBox, { backgroundColor: `${color}1a` }]}>
              <Icon source={icon} size={22} color={color} />
            </View>
          ) : null}
        </View>
      </Card.Content>
    </Card>
  );
}

export function Row({ label, value, bold }) {
  return (
    <View style={[styles.row, { paddingVertical: 4 }]}>
      <Text style={{ color: '#6b7280', flex: 1 }}>{label}</Text>
      <Text style={{ fontWeight: bold ? '700' : '400', flexShrink: 1, textAlign: 'right' }}>{value}</Text>
    </View>
  );
}

export function SectionTitle({ children, right }) {
  return (
    <View style={[styles.row, { marginTop: 16, marginBottom: 8 }]}>
      <Text variant="titleMedium" style={{ fontWeight: '700', flex: 1 }}>
        {children}
      </Text>
      {right}
    </View>
  );
}

/** options: strings, or { value, label } objects. */
export function ChipSelect({ options, value, onChange, label, format = labelize, error }) {
  return (
    <View style={{ marginBottom: 12 }}>
      {label ? (
        <Text variant="labelLarge" style={{ marginBottom: 6 }}>
          {label}
        </Text>
      ) : null}
      <View style={styles.chipWrap}>
        {options.map((option) => {
          const optionValue = typeof option === 'object' ? option.value : option;
          const optionLabel = typeof option === 'object' ? option.label : format(option);
          const selected = value === optionValue;
          return (
            <Chip key={String(optionValue)} selected={selected} showSelectedCheck={false} onPress={() => onChange(optionValue)} mode={selected ? 'flat' : 'outlined'} style={{ marginRight: 6, marginBottom: 6 }}>
              {optionLabel}
            </Chip>
          );
        })}
      </View>
      {error ? <Text style={{ color: theme.colors.error, fontSize: 12 }}>{error}</Text> : null}
    </View>
  );
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.colors.background },
  content: { padding: 16, paddingBottom: 32 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  row: { flexDirection: 'row', alignItems: 'center' },
  statCard: { backgroundColor: '#fff', marginBottom: 12, borderWidth: 1, borderColor: '#e5e7eb' },
  iconBox: { width: 42, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  card: { backgroundColor: '#fff', marginBottom: 12, borderWidth: 1, borderColor: '#e5e7eb' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  half: { width: '48.5%' },
});
