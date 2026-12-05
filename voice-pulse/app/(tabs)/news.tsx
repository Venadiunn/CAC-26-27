import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Button, Card, Text } from 'react-native-paper';
import { aiMode } from '../../services/ai';
import { canReviewNews, formatNewsDate, getCachedNews, getNews, newsReviewEnabled } from '../../services/news';
import { colors, layout, radii, spacing } from '../../theme';
import type { NewsFeed } from '../../types';

export default function NewsScreen() {
  const router = useRouter();
  const [feed, setFeed] = useState<NewsFeed | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [reviewer, setReviewer] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(false);
    void getNews()
      .then((result) => { if (active) setFeed(result); })
      .catch(async (cause: unknown) => {
        const fallback = await getCachedNews(cause);
        if (active) {
          setFeed(fallback);
          setError(true);
        }
      })
      .finally(() => { if (active) setLoading(false); });
    if (newsReviewEnabled) {
      void canReviewNews().then((result) => { if (active) setReviewer(result); }).catch(() => undefined);
    }
    return () => { active = false; };
  }, [refresh]);

  const updated = formatNewsDate(feed?.lastUpdatedAt, 'America/Chicago');
  const retry = () => setRefresh((value) => value + 1);
  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={retry} />}
    >
      <View style={styles.inner}>
        <Text variant="headlineMedium" style={styles.heading}>Civic news</Text>
        <Text style={styles.meta}>Reviewed civic updates from across Missouri.</Text>
        {aiMode === 'fixture' ? <Text style={styles.meta}>This preview contains sample stories for testing.</Text> : null}
        {updated ? <Text style={styles.meta}>Last published update {updated}</Text> : null}
        {reviewer ? <Button onPress={() => router.push('/review')}>Review incoming stories</Button> : null}
        {error ? (
          <Card style={styles.card}>
            <Card.Content>
              <Text accessibilityRole="alert" style={styles.meta}>
                {feed?.articles.length ? 'Showing the last loaded stories. The feed could not refresh.' : 'The news feed is unavailable.'}
              </Text>
              <Button onPress={retry}>Try again</Button>
            </Card.Content>
          </Card>
        ) : null}
        {loading && !feed ? <Text accessibilityLiveRegion="polite" style={styles.meta}>Loading news…</Text> : null}
        {!loading && !error && !feed?.articles.length ? (
          <Card style={styles.card}>
            <Card.Content>
              <Text style={styles.heading}>No stories have been published yet.</Text>
              <Button onPress={retry}>Refresh news</Button>
            </Card.Content>
          </Card>
        ) : null}
        {feed?.articles.map((article) => (
          <Card
            key={article.id}
            style={styles.card}
            onPress={() => router.push({ pathname: '/story/[id]', params: { id: article.id } })}
          >
            <Card.Content>
              <Text variant="titleMedium" style={styles.heading}>{article.title}</Text>
              <Text style={styles.meta}>{[article.sourceName, formatNewsDate(article.publishedAt)].filter(Boolean).join(' · ')}</Text>
              {article.tags.length ? <Text style={styles.meta}>{article.tags.join(' · ')}</Text> : null}
              {article.excerpt ? <Text numberOfLines={3} style={styles.meta}>{article.excerpt}</Text> : null}
            </Card.Content>
          </Card>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { paddingVertical: spacing.lg },
  inner: { width: '100%', maxWidth: layout.maxContentWidth, alignSelf: 'center', paddingHorizontal: spacing.md, gap: spacing.sm },
  heading: { color: colors.text, fontWeight: '700' },
  meta: { color: colors.muted, lineHeight: 22 },
  card: { backgroundColor: colors.surface, borderRadius: radii.lg, borderColor: colors.border, borderWidth: 1 },
});
