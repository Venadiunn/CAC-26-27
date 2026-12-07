import type { ReactNode } from 'react';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Search } from 'lucide-react-native';
import { Button, Card, Chip, Text, TextInput } from '../../components/ui';
import { selectNews, type NewsSort } from '../../data/news-catalogue';
import { aiMode } from '../../services/ai';
import { canReviewNews, formatNewsDate, getCachedNews, getNews, newsReviewEnabled } from '../../services/news';
import { colors, layout, radii, spacing } from '../../theme';
import type { NewsFeed } from '../../types';

export default function NewsScreen({ embedded = false, header }: { embedded?: boolean; header?: ReactNode } = {}) {
  const router = useRouter();
  const [feed, setFeed] = useState<NewsFeed | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [reviewer, setReviewer] = useState(false);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [sort, setSort] = useState<NewsSort>('newest');
  const [visibleCount, setVisibleCount] = useState(20);
  const [showTopics, setShowTopics] = useState(false);
  const articles = useMemo(() => selectNews(feed?.articles ?? [], query, category, sort), [feed, query, category, sort]);
  const categories = useMemo(() => [...new Set(feed?.articles.flatMap((article) => article.tags) ?? [])].sort(), [feed]);
  // Clear state for the new asynchronous load so stale records are not shown as current.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setVisibleCount(20), [query, category, sort]);

  useEffect(() => {
    let active = true;
    // Clear state for the new asynchronous load so stale records are not shown as current.
    // eslint-disable-next-line react-hooks/set-state-in-effect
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
      contentContainerStyle={[styles.content, embedded && { paddingTop: 0 }]}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={retry} />}
    >
      {header}
      <View style={styles.inner}>
        <Text variant={embedded ? 'titleMedium' : 'headlineMedium'} style={styles.heading}>Civic news</Text>
        <Text style={styles.meta}>Reviewed civic updates from across Missouri.</Text>
        {aiMode === 'fixture' ? <Text style={styles.meta}>This preview contains sample stories for testing.</Text> : null}
        {updated ? <Text style={styles.meta}>Last published update {updated}</Text> : null}
        <TextInput placeholder="Search news, places or publishers" accessibilityLabel="Search civic news" value={query} onChangeText={setQuery}
          left={<TextInput.Icon icon={(props) => <Search {...props} />} />}
          placeholderTextColor={colors.muted} style={styles.search} autoCorrect={false} returnKeyType="search" />
        <View style={styles.controls}>
          <Button mode={category ? 'contained' : 'outlined'} accessibilityState={{ expanded: showTopics, selected: Boolean(category) }} onPress={() => setShowTopics((value) => !value)}>{showTopics ? 'Hide topics' : category ? `Topic: ${category}` : 'Filter topics'}</Button>
        </View>
        {showTopics ? <View style={styles.controls}>
          <Chip showSelectedCheck={false} selected={!category} style={!category ? styles.selectedChip : styles.chip}
            textStyle={!category ? styles.selectedChipText : styles.chipText} onPress={() => setCategory('')}>All topics</Chip>
          {categories.map((topic) => <Chip showSelectedCheck={false} key={topic} selected={category === topic}
            style={category === topic ? styles.selectedChip : styles.chip} textStyle={category === topic ? styles.selectedChipText : styles.chipText}
            onPress={() => setCategory(topic)}>{topic}</Chip>)}
        </View> : null}
        <Text style={styles.meta}>Sort stories</Text>
        <View style={styles.controls}>
          {([['newest', 'Newest'], ['oldest', 'Oldest'], ['title', 'Title A–Z']] as const).map(([value, label]) => (
            <Chip showSelectedCheck={false} key={value} selected={sort === value} style={sort === value ? styles.selectedChip : styles.chip}
              textStyle={sort === value ? styles.selectedChipText : styles.chipText} onPress={() => setSort(value)}>{label}</Chip>
          ))}
        </View>
        {feed ? <Text accessibilityLiveRegion="polite" style={styles.meta}>{articles.length} of {feed.articles.length} stories{query.trim() ? ` matching “${query.trim()}”` : ''}</Text> : null}
        {feed?.articles.length ? <Text style={styles.meta}>Dates refer to the original publication. Older notices may describe past events or closed application periods.</Text> : null}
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
        {!loading && Boolean(feed?.articles.length) && !articles.length ? <View>
          <Text style={styles.heading}>No stories match your search.</Text>
          <Button onPress={() => { setQuery(''); setCategory(''); }}>Clear search and topic</Button>
        </View> : null}
        {articles.slice(0, visibleCount).map((article) => (
          <Card
            key={article.id}
            style={styles.card}
            onPress={() => router.push({ pathname: '/story/[id]', params: { id: article.id } })}
          >
            <Card.Content>
              <Text variant="titleMedium" style={styles.heading}>{article.title}</Text>
              <Text style={styles.meta}>{[article.sourceName, formatNewsDate(article.publishedAt)].filter(Boolean).join(' · ')}</Text>
              {article.tags.length ? <Text style={styles.meta}>{article.tags.join(' · ')}</Text> : null}
              {article.summary || article.excerpt ? <Text numberOfLines={3} style={styles.meta}>{article.summary || article.excerpt}</Text> : null}
            </Card.Content>
          </Card>
        ))}
        {articles.length > visibleCount ? <Button mode="outlined" onPress={() => setVisibleCount((count) => count + 20)}>Show more stories ({articles.length - visibleCount} remaining)</Button> : null}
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
  controls: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: { backgroundColor: colors.surfaceAlt },
  selectedChip: { backgroundColor: colors.primary },
  chipText: { color: colors.text },
  selectedChipText: { color: colors.onPrimary },
  search: { color: colors.text, backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1,
    borderRadius: radii.lg, paddingHorizontal: spacing.md, minHeight: 50, fontSize: 16 },
  card: { marginTop: spacing.xs, backgroundColor: colors.surface, borderRadius: radii.lg, borderColor: colors.border, borderWidth: 1 },
});
