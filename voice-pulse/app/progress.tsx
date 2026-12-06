import { useRouter } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Button, Card, Chip, Text } from 'react-native-paper';
import { colors, layout, radii, spacing } from '../theme';

const updates = [
  {
    title: 'Available to explore', status: 'Public app',
    body: 'Browse civic topics and published news, save issues on this device, explore the Missouri House directory, and prepare an editable advocacy message.',
  },
  {
    title: 'Keeping information traceable', status: 'In testing',
    body: 'We are testing reviewed issue claims, source-change alerts, and a separate approval process for news updates. These tools are being checked before a wider release.',
  },
  {
    title: 'Testing how we collect information', status: 'Current focus',
    body: 'Our benchmark includes 60 core cases and 10 additional official documents. We captured 11 official PDFs and prepared shared text inputs covering 27 pages. Source checks led to a preserved second version of the document labels.',
  },
  {
    title: 'Checking tools before adopting them', status: 'Not complete',
    body: 'On 10 generated JavaScript pages, the browser tool recovered all 10 notices and 30 expected fields. This is a controlled test, not a claim about coverage of official websites. Paired extraction tests and measured reviewer time are still ahead.',
  },
  {
    title: 'Improving Civic Helper', status: 'Limited pilot',
    body: 'The AI pilot includes clearer errors, automatic technical reports, conversation formatting and usage limits. Answer-quality testing found problems, so the broader AI release has not passed its quality checks. Pilot access remains limited.',
  },
];

export default function ProgressScreen() {
  const router = useRouter();
  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content}>
      <View style={styles.inner}>
        <Button mode="text" onPress={() => router.replace('/')} style={styles.back}>Back to VOICE Pulse</Button>
        <Text style={styles.eyebrow}>DEVELOPMENT UPDATE · DECEMBER 6, 2026</Text>
        <Text variant="headlineMedium" style={styles.title}>What we’re working on</Text>
        <Text style={styles.intro}>See what you can use today and what we’re still verifying. This is a dated progress update, not a live service-status report.</Text>
        {updates.map(({ title, status, body }) => (
          <Card key={title} style={styles.card}>
            <Card.Content>
              <Chip compact style={styles.chip} textStyle={styles.chipText}>{status}</Chip>
              <Text variant="titleLarge" style={styles.cardTitle}>{title}</Text>
              <Text style={styles.body}>{body}</Text>
            </Card.Content>
          </Card>
        ))}
        <Text style={styles.note}>We are finishing the source benchmark before moving to the next development milestone. Public information should still be checked against its original source.</Text>
        <Button mode="contained" onPress={() => router.push('/issues')}>Explore civic issues</Button>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: 48 },
  inner: { width: '100%', maxWidth: layout.maxContentWidth, alignSelf: 'center', gap: spacing.md },
  back: { alignSelf: 'flex-start' },
  eyebrow: { color: colors.primary, fontWeight: '700', fontSize: 12, letterSpacing: 1 },
  title: { color: colors.text, fontWeight: '700' },
  intro: { color: colors.textSoft, fontSize: 16, lineHeight: 25 },
  card: { backgroundColor: colors.surface, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.border },
  chip: { alignSelf: 'flex-start', backgroundColor: colors.surfaceAlt, marginBottom: spacing.sm },
  chipText: { color: colors.primary },
  cardTitle: { color: colors.text, marginBottom: spacing.sm },
  body: { color: colors.textSoft, lineHeight: 24, fontSize: 15 },
  note: { color: colors.textSoft, lineHeight: 22 },
});
