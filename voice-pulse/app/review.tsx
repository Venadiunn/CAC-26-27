import { useEffect, useState } from 'react';
import { Linking, ScrollView, StyleSheet, View } from 'react-native';
import { Button, Card, Text, TextInput } from '../components/ui';
import BackButton from '../components/BackButton';
import IssueClaimReview from '../components/IssueClaimReview';
import NewsReviewCard, { ReviewIssuePicker } from '../components/NewsReviewCard';
import { newsSearchQuery } from '../data/news-search';
import { requestApi } from '../services/client-api';
import { formatNewsDate, getPendingNews, newsReviewEnabled, submitNews, type NewsReviewQueue } from '../services/news';
import { colors, layout, spacing } from '../theme';
import type { NewsSubmission, PendingArticle } from '../types';

const emptySubmission: NewsSubmission = { url: '', title: '', publisher: '', issueId: '', publishedOn: '' };

export default function ReviewScreen() {
  const [queue, setQueue] = useState<NewsReviewQueue | null>(null);
  const [submission, setSubmission] = useState(emptySubmission);
  const [message, setMessage] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [checkedAt, setCheckedAt] = useState(Date.now);

  useEffect(() => {
    let active = true;
    if (newsReviewEnabled) {
      void getPendingNews()
        .then((result) => { if (active) { setQueue(result); setCheckedAt(Date.now()); } })
        .catch((error: unknown) => { if (active) setMessage(error instanceof Error ? error.message : 'Review is unavailable.'); });
    }
    return () => { active = false; };
  }, [refresh]);

  const run = async (task: () => Promise<string>) => {
    setBusy(true);
    try {
      setMessage(await task());
      return true;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not complete the reviewer action.');
      return false;
    } finally {
      setBusy(false);
      setRefresh((value) => value + 1);
    }
  };

  const editSubmission = (change: Partial<NewsSubmission>) => setSubmission((current) => ({ ...current, ...change }));
  const query = newsSearchQuery(submission.issueId);
  const groups = new Map<string, PendingArticle[]>();
  for (const item of queue?.articles ?? []) {
    const key = item.groupKey ?? item.id;
    const group = groups.get(key) ?? [];
    group.push(item);
    groups.set(key, group);
  }

  return (
    <ScrollView style={styles.container}>
      <View style={styles.content}>
        <BackButton />
        <Text variant="headlineMedium" style={styles.title}>News review</Text>
        <Text accessibilityLiveRegion="polite" style={styles.note}>
          {message || (!newsReviewEnabled ? 'Review is available to authorized reviewers.' : queue ? 'Check the original source before publishing.' : 'Checking reviewer access…')}
        </Text>
        {queue ? (
          <>
            <Card style={styles.card}><Card.Content>
              <Text variant="titleMedium">Latest source checks</Text>
              {(queue.intake ?? []).map((source) => <View key={source.sourceId} style={{ marginTop: spacing.sm }}>
                <Text>{source.name}</Text>
                <Text style={styles.note}>{source.leaseUntil && source.leaseUntil > checkedAt ? 'Running'
                  : source.outcome === 'success' ? 'Check succeeded'
                    : source.outcome === 'manual_review' ? 'Manual review required'
                      : source.outcome === 'retrying' ? 'Waiting for retry'
                        : source.windowStart ? 'Older check has no recorded outcome' : 'Not checked yet'}</Text>
                {source.reason ? <Text style={styles.note}>{source.reason}</Text> : null}
                {source.finishedAt ? <Text style={styles.note}>Checked {formatNewsDate(source.finishedAt)}</Text> : null}
                {source.baselineAt ? <Text style={styles.note}>Baseline contains {source.baselineItems ?? 0} records.</Text> : null}
              </View>)}
            </Card.Content></Card>
            <View style={styles.buttons}>
              <Button disabled={busy} onPress={() => void run(async () => {
                const result = await requestApi<{ scheduled: number }>('/api/review/poll', {});
                return `Queued ${result.scheduled} feed checks. Refresh after the queue runs.`;
              })}>Check feeds</Button>
              <Button disabled={busy} onPress={() => setRefresh((value) => value + 1)}>Refresh queue</Button>
              {queue.availabilityEnabled ? <Button disabled={busy} onPress={() => void run(async () => {
                const result = await requestApi<{ recorded: boolean; results?: { ok: boolean }[] }>('/api/review/availability', {});
                return result.recorded
                  ? `Manual API check: ${result.results?.filter((check) => check.ok).length ?? 0}/3 routes passed. Manual checks are excluded from scheduled availability evidence.`
                  : 'A manual check is already recorded for this quarter-hour. Scheduled measurements continue separately.';
              })}>Check release API</Button> : null}
              {queue.searchEnabled ? <Button disabled={busy} onPress={() => void run(async () => {
                await requestApi('/api/review/search', {});
                return 'Queued today’s topic searches. Categories already checked are skipped.';
              })}>Run today’s searches</Button> : null}
              {queue.issueReview ? <Button disabled={busy} onPress={() => void run(async () => {
                const result = await requestApi<{ applied: number; failed: number }>('/api/review/publish', {});
                return `Published ${result.applied} approved revisions. ${result.failed} failed.`;
              })}>Publish approved changes</Button> : null}
              {queue.modelCheck ? <Button disabled={busy} onPress={() => void run(async () => {
                const result = await requestApi<{ extractionPassed: boolean | null; aiPassed: boolean | null }>('/api/review/smoke', {}, 75_000);
                return [result.extractionPassed && 'Synthetic extraction passed.', result.aiPassed && 'Interactive inference passed.']
                  .filter(Boolean).join(' ');
              })}>Test model</Button> : null}
            </View>
            {queue.searchEnabled ? <Text style={styles.note}>{queue.discovery
              ? `Search on ${formatNewsDate(queue.discovery.day)} · ${queue.discovery.searches}/${queue.discovery.scheduled} started · ${queue.discovery.candidates} queued · ${queue.discovery.failed} failed`
              : 'No automated searches have run yet.'}</Text> : null}
            <Card style={styles.card}>
              <Card.Content style={styles.fields}>
                <Text variant="titleMedium" style={styles.title}>Find and submit a story</Text>
                <ReviewIssuePicker selected={submission.issueId ? [submission.issueId] : []} limit={1}
                  onChange={([issueId = '']) => editSubmission({ issueId })} />
                {query ? <Button mode="outlined" onPress={() => void Linking.openURL(`https://www.google.com/search?q=${encodeURIComponent(query)}`)
                  .catch(() => setMessage('Could not open Google Search.'))}>Open in Google</Button> : null}
                <TextInput mode="outlined" label="Original publisher URL" accessibilityLabel="Original publisher URL"
                  value={submission.url} keyboardType="url" autoCapitalize="none"
                  maxLength={1000} onChangeText={(url) => editSubmission({ url })} />
                <TextInput mode="outlined" label="Headline from the publisher" accessibilityLabel="Headline from the publisher"
                  value={submission.title} maxLength={240}
                  onChangeText={(title) => editSubmission({ title })} />
                <TextInput mode="outlined" label="Publisher name (for a new source)" accessibilityLabel="Publisher name (for a new source)"
                  value={submission.publisher} maxLength={120}
                  onChangeText={(publisher) => editSubmission({ publisher })} />
                <TextInput mode="outlined" label="Publication date (YYYY-MM-DD, if known)" value={submission.publishedOn}
                  accessibilityLabel="Publication date (YYYY-MM-DD, if known)"
                  onChangeText={(publishedOn) => editSubmission({ publishedOn })} maxLength={10} />
                <Button mode="contained" disabled={busy || !submission.issueId || !submission.url.trim() || !submission.title.trim()}
                  onPress={() => void run(async () => {
                    await submitNews(submission);
                    setSubmission(emptySubmission);
                    return 'Story added to the review queue.';
                  })}>Submit for review</Button>
              </Card.Content>
            </Card>
            <Text variant="titleLarge" style={styles.title}>Review queue</Text>
            {queue.articles.length === 0 ? <Text style={styles.note}>No story versions are waiting for review.</Text> : null}
          </>
        ) : null}
        {[...groups].map(([groupKey, articles]) => (
          <View key={groupKey} style={styles.fields}>
            {articles.length > 1 ? <Text style={styles.note}>Related coverage · Choose the lead story and supporting link.</Text> : null}
            {articles.map((article) => <NewsReviewCard key={article.id + article.versionHash}
              article={article} alternatives={articles.filter((item) => item.id !== article.id)} busy={busy} run={run} />)}
          </View>
        ))}
        {queue?.issueReview ? <IssueClaimReview refresh={refresh} busy={busy} run={run} /> : null}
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
  fields: { gap: spacing.sm },
});
