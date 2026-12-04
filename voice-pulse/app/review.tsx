import { useEffect, useState } from 'react';
import { Linking, ScrollView, StyleSheet, View } from 'react-native';
import { Button, Card, Text } from 'react-native-paper';
import BackButton from '../components/BackButton';
import { aiMode } from '../services/ai';
import { requestApi } from '../services/client-api';
import { approveNews, formatNewsDate, getPendingNews } from '../services/news';
import { colors, layout, spacing } from '../theme';
import type { PendingArticle } from '../types';

export default function ReviewScreen() {
  const [articles, setArticles] = useState<PendingArticle[] | null>(null);
  const [message, setMessage] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    if (aiMode === 'pilot') {
      void getPendingNews()
        .then((items) => { if (active) setArticles(items); })
        .catch((error: unknown) => { if (active) setMessage(error instanceof Error ? error.message : 'Review is unavailable.'); });
    }
    return () => { active = false; };
  }, [refresh]);

  const run = async (task: () => Promise<string>) => {
    setBusy(true);
    try {
      setMessage(await task());
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not complete the reviewer action.');
    } finally {
      setBusy(false);
      setRefresh((value) => value + 1);
    }
  };

  return (
    <ScrollView style={styles.container}>
      <View style={styles.content}>
        <BackButton />
        <Text variant="headlineMedium" style={styles.title}>News review</Text>
        <Text accessibilityLiveRegion="polite" style={styles.note}>
          {message || (aiMode !== 'pilot' ? 'Review is available in the authorized pilot.' : articles ? 'Open the original link and check the exact item before publishing.' : 'Checking reviewer access…')}
        </Text>
        {articles ? (
          <View style={styles.buttons}>
            <Button disabled={busy} onPress={() => void run(async () => {
              const result = await requestApi<{ scheduled: number }>('/api/review/poll', {});
              return `Queued ${result.scheduled} source checks. Refresh after the queue runs.`;
            })}>Check feeds</Button>
            <Button disabled={busy} onPress={() => setRefresh((value) => value + 1)}>Refresh queue</Button>
            <Button disabled={busy} onPress={() => void run(async () => {
              await requestApi('/api/review/smoke', {}, 75_000);
              return 'The synthetic extraction and interactive model checks passed.';
            })}>Test model</Button>
          </View>
        ) : null}
        {articles?.length === 0 ? <Text style={styles.note}>No story versions are waiting for review.</Text> : null}
        {articles?.map((article) => (
          <Card key={article.id + article.versionHash} style={styles.card}>
            <Card.Content>
              <Text variant="titleMedium" style={styles.title}>{article.title}</Text>
              <Text style={styles.note}>{article.sourceName}</Text>
              <Text style={styles.note}>{formatNewsDate(article.publishedAt) ?? 'Publication date unavailable'}</Text>
              <Text style={styles.note}>{article.extractionStatus === 'grounded' ? 'Extracted evidence' : 'Link only'}</Text>
              {article.evidence?.map((span) => <Text key={span.kind + span.start} style={styles.note}>{span.text}</Text>)}
              <View style={styles.buttons}>
                <Button onPress={() => void Linking.openURL(article.canonicalUrl).catch(() => setMessage('Could not open the source.'))}>Open publisher</Button>
                <Button disabled={busy} mode="contained" onPress={() => void run(async () => {
                  await approveNews(article.id, article.versionHash);
                  return 'Approved story version published.';
                })}>Publish this version</Button>
              </View>
            </Card.Content>
          </Card>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { width: '100%', alignSelf: 'center', maxWidth: layout.maxContentWidth, padding: spacing.md, gap: spacing.md },
  title: { color: colors.text, fontWeight: '700' },
  note: { color: colors.muted, lineHeight: 22 },
  card: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm },
});
