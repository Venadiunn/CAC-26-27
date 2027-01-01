import { useInterests } from '../../lib/interest-context';
import { rankTopics } from '../../lib/interests';
import type { ReactNode } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Carousel } from '../../components/Carousel';
import { c, Choices, CivicTitle, Headline, ResultLink, SearchField, useColumns } from '../../components/CivicLayout';
import { Button, Text } from '../../components/ui';
import { selectNews, type NewsSort } from '../../data/news-catalogue';
import { aiMode } from '../../services/ai';
import { canReviewNews, formatNewsDate, getCachedNews, getNews, newsReviewEnabled } from '../../services/news';
import { dashboard as d } from '../../theme';
import type { Article, NewsFeed } from '../../types';

export default function NewsScreen({ embedded = false, active = true, header }: {
  embedded?: boolean;
  active?: boolean;
  header?: ReactNode;
} = {}) {
  const router = useRouter();
  const [feed, setFeed] = useState<NewsFeed | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [reviewer, setReviewer] = useState(false);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const { selected } = useInterests();
  const [order, setOrder] = useState<NewsSort | 'interests'>('newest');
  const sort = order === 'interests' && !selected.length ? 'newest' : order;
  const [visibleCount, setVisibleCount] = useState(20);
  const [showTopics, setShowTopics] = useState(false);
  const articles = useMemo(() => {
    const matches = selectNews(feed?.articles ?? [], query, category, sort === 'interests' ? 'newest' : sort);
    return rankTopics(matches, story => story.tags, selected, [], sort !== 'interests' || !!query.trim() || !!category);
  }, [feed, query, category, sort, selected]);
  const categories = useMemo(() => [...new Set(feed?.articles.flatMap((article) => article.tags) ?? [])].sort(), [feed]);
  // Clear state for the new asynchronous load so stale records are not shown as current.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setVisibleCount(20), [query, category, sort]);

  useFocusEffect(useCallback(() => {
    if (!active) return;
    let current = true;
    setLoading(true);
    setError(false);
    void getNews()
      .then(result => { if (current) setFeed(result); })
      .catch(async (cause: unknown) => {
        const fallback = await getCachedNews(cause);
        if (current) {
          setFeed(fallback);
          setError(true);
        }
      })
      .finally(() => { if (current) setLoading(false); });
    if (newsReviewEnabled) {
      void canReviewNews()
        .then(result => { if (current) setReviewer(result); })
        .catch(() => { if (current) setReviewer(false); });
    }
    return () => { current = false; };
    // An explicit refresh invalidates the current load while this route is focused.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, refresh]));

  const updated = formatNewsDate(feed?.lastUpdatedAt, 'America/Chicago');
  const retry = () => setRefresh((value) => value + 1);
  const [showAll, setShowAll] = useState(false);
  const wide = useColumns();
  const featured = !showAll && !query.trim() && !category && sort === 'newest' ? articles.slice(0, 3) : [];
  const remaining = articles.slice(featured.length, visibleCount);
  const open = (id: string) => router.push({ pathname: '/story/[id]', params: { id } });
  const credit = (story: Article) => [story.sourceName, formatNewsDate(story.publishedAt)].filter(Boolean).join(' · ');
  return <ScrollView style={c.page} keyboardShouldPersistTaps="handled"
    refreshControl={<RefreshControl refreshing={loading} onRefresh={retry} />}>
    <View style={c.wrap}>
      {header}
      {!embedded && <CivicTitle title="Civic news" label="Missouri" />}
      <Text style={[d.caption, c.center]}>{aiMode === 'fixture' ? 'This preview contains sample stories for testing.' : 'Reviewed civic updates from across Missouri.'}
        {updated ? ` Last published update ${updated}.` : ''}</Text>
      <SearchField label="Search civic news" placeholder="Search news, places or publishers" value={query} onChange={setQuery} />
      <View style={[c.actions, c.centeredRow]}>
        <Choices label="Sort stories" wrap options={[[ 'newest', 'Newest' ], [ 'oldest', 'Oldest' ], [ 'title', 'Title A–Z' ],
          ...(selected.length && !query.trim() && !category ? [['interests', 'For you'] as const] : [])] as const}
          value={sort === 'interests' && (query.trim() || category) ? 'newest' : sort} onSelect={setOrder} />
        <Button mode={category ? 'contained' : 'outlined'} accessibilityState={{ expanded: showTopics }}
          onPress={() => setShowTopics(value => !value)}>{showTopics ? 'Hide topics' : category ? `Topic: ${category}` : 'Filter topics'}</Button>
        <Button disabled={loading} onPress={retry}>Refresh</Button>
      </View>
      {showTopics && <Choices label="News topics" wrap options={[['', 'All topics'], ...categories.map(t => [t, t] as const)]}
        value={category} onSelect={setCategory} />}
      {reviewer && <Button onPress={() => router.push('/review')}>Review incoming stories</Button>}
      {error && <View style={[c.panel, c.content]}>
        <Text accessibilityRole="alert" style={c.summary}>{feed?.articles.length
          ? 'Showing the last loaded stories. The feed could not refresh.' : 'The news feed is unavailable.'}</Text>
        <Button onPress={retry}>Try again</Button>
      </View>}
      {loading && <Text accessibilityLiveRegion="polite" style={d.caption}>{feed ? 'Refreshing news…' : 'Loading news…'}</Text>}
      {!loading && !error && !feed?.articles.length && <View style={[c.panel, c.content]}>
        <Text style={d.section}>No stories have been published yet.</Text>
        <Button onPress={retry}>Refresh news</Button>
      </View>}
      {!!feed?.articles.length && <>
        <View style={c.actions}>
          <Text style={[d.section, { marginRight: 'auto' }]} accessibilityRole="header">{featured.length ? 'In the news' : 'Stories'}</Text>
          <Text accessibilityLiveRegion="polite" style={d.caption}>
            {articles.length} of {feed.articles.length} stories{query.trim() ? ` matching “${query.trim()}”` : ''}
          </Text>
          {!query.trim() && !category && sort === 'newest' &&
            <Button onPress={() => setShowAll(value => !value)}>{showAll ? 'Show featured' : 'View all stories'}</Button>}
        </View>
        <Text style={d.caption}>Dates show original publication. Older notices may describe past events or closed applications.</Text>
      </>}
      {!loading && !!feed?.articles.length && !articles.length && <View style={[c.panel, c.content]}>
        <Text style={d.section}>No stories match your search.</Text>
        <Button onPress={() => { setQuery(''); setCategory(''); }}>Clear search and topic</Button>
      </View>}
      {!!featured.length && <View style={[c.panel, styles.feature]}>
        <Carousel label="featured story" items={featured} title={story => story.title} renderItem={story =>
          <View style={styles.lead}>
            <Text style={[c.label, c.center]}>{credit(story)}</Text>
            <Headline centered>{story.title}</Headline>
            {!!(story.summary || story.excerpt) && <Text style={[c.summary, c.center]} numberOfLines={3}>{story.summary || story.excerpt}</Text>}
            <View style={[c.actions, c.centeredRow]}>
              <Button mode="contained" buttonColor={d.red} onPress={() => open(story.id)}>Read story</Button>
              <Text style={d.caption}>{story.tags.join(' · ')}</Text>
            </View>
          </View>} />
      </View>}
      {!!featured.length && !!remaining.length && <Text accessibilityRole="header" style={d.section}>More stories</Text>}
      <View style={c.grid}>
        {remaining.map(story => <ResultLink key={story.id} label={credit(story)} title={story.title} wide={wide}
          summary={story.summary || story.excerpt} meta={story.tags.join(' · ')} onPress={() => open(story.id)} />)}
      </View>
      {articles.length > visibleCount && <Button mode="outlined" onPress={() => setVisibleCount(count => count + 20)}>
        Show more stories ({articles.length - visibleCount} remaining)
      </Button>}
    </View>
  </ScrollView>;
}

const styles = StyleSheet.create({
  feature: { overflow: 'hidden', borderTopWidth: 4, borderTopColor: d.red },
  lead: { padding: 16, gap: 10, width: '100%', maxWidth: 820, alignSelf: 'center' },
});
