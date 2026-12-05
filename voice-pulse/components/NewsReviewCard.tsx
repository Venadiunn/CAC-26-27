import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { Button, Card, Checkbox, Chip, Text, TextInput } from 'react-native-paper';
import { getIssueById, searchIssues } from '../services/issues';
import { approveNews, formatNewsDate, rejectNews } from '../services/news';
import { colors, spacing } from '../theme';
import type { NewsReview, PendingArticle } from '../types';

export function ReviewIssuePicker({ selected, onChange, limit }: {
  selected: string[];
  onChange: (ids: string[]) => void;
  limit: number;
}) {
  const [query, setQuery] = useState('');
  const suggestions = query.trim().length >= 2 && (selected.length < limit || limit === 1)
    ? searchIssues(query).filter(({ id }) => !selected.includes(id)).slice(0, 5)
    : [];
  return (
    <View style={styles.fields}>
      <TextInput label="Find a topic" accessibilityLabel="Find a topic" mode="outlined" value={query} onChangeText={setQuery} />
      {selected.length > 0 ? (
        <View style={styles.buttons}>
          {selected.map((id) => (
            <Chip key={id} closeIconAccessibilityLabel={`Remove ${getIssueById(id)?.title ?? id}`}
              onClose={() => onChange(selected.filter((candidate) => candidate !== id))}>
              {getIssueById(id)?.title ?? id}
            </Chip>
          ))}
        </View>
      ) : null}
      {suggestions.map(({ id, title, category }) => (
        <Button key={id} onPress={() => {
          onChange(limit === 1 ? [id] : [...selected, id]);
          setQuery('');
        }}>{title} · {category}</Button>
      ))}
    </View>
  );
}

export type ReviewAction = (action: () => Promise<string>) => Promise<boolean>;

export default function NewsReviewCard({ article, alternatives, busy, run }: {
  article: PendingArticle;
  alternatives: PendingArticle[];
  busy: boolean;
  run: ReviewAction;
}) {
  const [editing, setEditing] = useState(false);
  const [reason, setReason] = useState('');
  const [draft, setDraft] = useState<NewsReview>(() => ({
    issueIds: article.relatedIssueIds ?? [],
    jurisdiction: article.jurisdictions.find((area) => area !== 'Missouri') ?? 'Missouri statewide',
    governingBody: article.governingBody ?? '',
    publishedOn: article.publishedAt?.slice(0, 10) ?? '',
    eventOn: article.eventDate?.slice(0, 10) ?? '',
    officialRecordUrl: '',
    supportingUrl: '',
    verified: false,
  }));
  const edit = (change: Partial<NewsReview>) => setDraft((current) => ({ ...current, ...change, verified: change.verified ?? false }));
  const open = (url: string) => {
    void Linking.openURL(url).catch(() => run(async () => { throw new Error('Could not open the publisher link.'); }));
  };
  const sourceLine = [article.sourceName, formatNewsDate(article.publishedAt), article.extractionStatus === 'grounded' ? 'Evidence available' : 'Link only']
    .filter(Boolean).join(' · ');
  const recordLabel = article.publisherKind === 'reporting' ? 'Official record URL (required)' : 'Official record URL (if separate)';

  return (
    <Card style={styles.card}>
      <Card.Content>
        <Text variant="titleMedium" style={styles.title}>{article.title}</Text>
        <Text style={styles.note}>{sourceLine}</Text>
        <Text style={styles.note} selectable>{article.canonicalUrl}</Text>
        {article.tags.length ? <Text style={styles.note}>Suggested topics · {article.tags.join(', ')}</Text> : null}
        {article.intakeKind === 'search' ? <Text style={styles.note}>Search relevance {article.relevanceScore}/8</Text> : null}
        {article.eventDate ? <Text style={styles.note}>Event date · {formatNewsDate(article.eventDate)}</Text> : null}
        {article.evidence?.map((span) => <Text key={span.kind + span.start} style={styles.note}>{span.text}</Text>)}
        {article.publishedLead ? (
          <Button onPress={() => open(article.publishedLead!.url)}>Open published lead story</Button>
        ) : null}
        <View style={styles.buttons}>
          <Button onPress={() => open(article.canonicalUrl)}>Open publisher</Button>
          <Button disabled={busy} mode={editing ? 'text' : 'outlined'} onPress={() => setEditing(!editing)}>
            {editing ? 'Close audit' : 'Review story'}
          </Button>
        </View>
        {editing ? (
          <View style={styles.fields}>
            <ReviewIssuePicker selected={draft.issueIds} limit={4} onChange={(issueIds) => edit({ issueIds })} />
            <TextInput mode="outlined" label="Missouri area affected" accessibilityLabel="Missouri area affected" value={draft.jurisdiction}
              onChangeText={(jurisdiction) => edit({ jurisdiction })} maxLength={100} />
            <TextInput mode="outlined" label="Responsible public body" accessibilityLabel="Responsible public body" value={draft.governingBody}
              onChangeText={(governingBody) => edit({ governingBody })} maxLength={150} />
            <TextInput mode="outlined" label="Publication date (YYYY-MM-DD)" accessibilityLabel="Publication date (YYYY-MM-DD)" value={draft.publishedOn}
              onChangeText={(publishedOn) => edit({ publishedOn })} maxLength={10} />
            <TextInput mode="outlined" label="Event date (YYYY-MM-DD)" accessibilityLabel="Event date (YYYY-MM-DD)" value={draft.eventOn}
              onChangeText={(eventOn) => edit({ eventOn })} maxLength={10} />
            <TextInput mode="outlined" label={recordLabel} accessibilityLabel={recordLabel}
              value={draft.officialRecordUrl} onChangeText={(officialRecordUrl) => edit({ officialRecordUrl })}
              keyboardType="url" autoCapitalize="none" maxLength={1000} />
            <TextInput mode="outlined" label="Additional coverage URL (optional)" value={draft.supportingUrl}
              accessibilityLabel="Additional coverage URL (optional)"
              onChangeText={(supportingUrl) => edit({ supportingUrl })} keyboardType="url" autoCapitalize="none" maxLength={1000} />
            {alternatives.map(({ id, canonicalUrl, sourceName }) => (
              <View key={id} style={styles.buttons}>
                <Button onPress={() => open(canonicalUrl)}>Open {sourceName}</Button>
                <Button onPress={() => edit({ supportingUrl: canonicalUrl })}>Use as additional coverage</Button>
              </View>
            ))}
            <Checkbox.Item status={draft.verified ? 'checked' : 'unchecked'}
              label="I checked the original publisher, Missouri relevance, and the claim against the source."
              onPress={() => edit({ verified: !draft.verified })} />
            <Button disabled={busy || !draft.verified || !draft.issueIds.length || !draft.jurisdiction.trim()
              || !draft.governingBody.trim() || (article.publisherKind === 'reporting' && !draft.officialRecordUrl.trim())}
              mode="contained" onPress={() => void run(async () => {
                await approveNews(article.id, article.versionHash, draft);
                return 'Approved story version published.';
              })}>Publish this version</Button>
            <TextInput mode="outlined" label="Rejection reason" accessibilityLabel="Rejection reason"
              value={reason} onChangeText={setReason} maxLength={400} />
            <Button disabled={busy || !reason.trim()} onPress={() => void run(async () => {
              await rejectNews(article.id, article.versionHash, reason);
              return 'Story version rejected.';
            })}>Reject this version</Button>
          </View>
        ) : null}
      </Card.Content>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1 },
  title: { color: colors.text, fontWeight: '700' },
  note: { color: colors.muted, lineHeight: 22 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm },
  fields: { gap: spacing.sm, marginVertical: spacing.sm },
});
