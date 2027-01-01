import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { colors } from '../theme';
import { Text } from './ui';
import { c, CivicTitle } from './CivicLayout';
import BackButton from './BackButton';

export default function AccountForm({ title, description, error, children, back, label = 'VOICE Pulse account' }: {
  title: string; description: string; error?: string; children: ReactNode; back?: boolean; label?: string;
}) {
  return <ScrollView style={c.page} contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
    <View style={[c.reader, styles.wrap]}>
      {back && <BackButton />}
      <CivicTitle title={title} label={label} />
      <Text style={[c.summary, c.center]}>{description}</Text>
      <View style={[c.panel, c.rule, styles.card]}>
        {children}
        {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      </View>
    </View>
  </ScrollView>;
}
const styles = StyleSheet.create({
  page: { flexGrow: 1, justifyContent: 'center', paddingVertical: 16 },
  wrap: { maxWidth: 520 },
  card: { padding: 18, gap: 12 },
  error: { color: colors.danger, lineHeight: 22 },
});
