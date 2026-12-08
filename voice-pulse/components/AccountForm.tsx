import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Text } from './ui';
import { colors, radii } from '../theme';

export default function AccountForm({ title, description, error, children }: {
  title: string; description: string; error?: string; children: ReactNode;
}) {
  return <ScrollView style={styles.scroll} contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
    <View style={styles.card}>
      <Text variant="headlineSmall">{title}</Text>
      <Text style={styles.description}>{description}</Text>
      {children}
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    </View>
  </ScrollView>;
}
const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: colors.background },
  page: { flexGrow: 1, padding: 20, justifyContent: 'center' },
  card: { width: '100%', maxWidth: 480, alignSelf: 'center', backgroundColor: colors.surface,
    borderWidth: 1, borderColor: colors.border, borderRadius: radii.lg, padding: 24, gap: 18 },
  description: { color: colors.textSoft, lineHeight: 22 },
  error: { color: colors.danger, lineHeight: 22 },
});
