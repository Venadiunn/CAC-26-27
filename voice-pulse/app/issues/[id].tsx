import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Linking, ScrollView, StyleSheet, View } from 'react-native';
import { Button, Card, Chip, Text } from '../../components/ui';
import BackButton from '../../components/BackButton';
import { issueClaimStatus } from '../../data/issue-claims';
import { getSavedIssues, removeSavedIssue, saveIssue } from '../../lib/storage';
import { useAuth } from '../../lib/auth-context';
import { useIssueCatalog } from '../../services/issue-catalog';
import { requestApi } from '../../services/client-api';
import type { IssueRecord } from '../../services/issues';
import { formatNewsDate } from '../../services/news';
import type { Article } from '../../types';
import { colors, layout, radii, shadows, spacing } from '../../theme';

export default function IssueDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session, loading: authLoading, syncing } = useAuth();
  const { records, source, downloadedAt, loading: catalogLoading } = useIssueCatalog();
  const issue = records.find((record) => record.id === id);
  const [saved, setSaved] = useState(false);
  const [storageError, setStorageError] = useState('');
  const [showDetail, setShowDetail] = useState(false);
  const [related, setRelated] = useState<{ issueId: string; stories: Pick<Article, 'id' | 'title' | 'sourceName' | 'publishedAt'>[] }>();

  useFocusEffect(useCallback(() => {
    if (!id) return;
    let active = true;
    setRelated(undefined);
    void requestApi<{ relatedStories: NonNullable<typeof related>['stories'] }>(`/api/issues/${encodeURIComponent(id)}`, undefined, 5_000)
      .then(({ relatedStories }) => {
        if (active && Array.isArray(relatedStories)) setRelated({ issueId: id, stories: relatedStories });
      }).catch(() => undefined);
    return () => { active = false; };
  }, [id]));

  useEffect(() => {
    if (authLoading || syncing) {
      return;
    }

    let active = true;
    // Clear state for the new asynchronous load so stale records are not shown as current.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSaved(false);
    setStorageError('');
    void (async () => {
      try {
        const savedIssues = await getSavedIssues<IssueRecord>();
        if (active) {
          setSaved(savedIssues.some((item) => item.id === id));
        }
      } catch (error) {
        if (active) {
          setStorageError(error instanceof Error ? error.message : 'Could not load saved status.');
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [id, session?.user.id, authLoading, syncing]);

  if (!issue) {
    return (
      <View style={styles.emptyState}>
        <BackButton />
        <Text variant="headlineMedium">{catalogLoading ? 'Loading issue…' : 'Issue not found'}</Text>
      </View>
    );
  }

  const toggleSave = async () => {
    setStorageError('');
    try {
      if (saved) {
        await removeSavedIssue<IssueRecord>((item) => item.id === issue.id);
        setSaved(false);
        return;
      }

      await saveIssue(issue);
      setSaved(true);
    } catch (error) {
      setStorageError(error instanceof Error ? error.message : 'Could not update saved issue.');
    }
  };

  const relatedTopics = records.filter((record) => issue.relatedIssues.includes(record.id));

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.innerWidth}>
        <BackButton />
        <Text variant="headlineMedium" style={styles.heading}>{issue.title}</Text>
        <Text style={styles.category}>{issue.category}</Text>
        <Text style={styles.caption}>{source === 'cached' ? 'Saved catalog copy · ' : ''}
          {issue.claims?.length ? 'Source checks are shown for each claim' : 'Awaiting individual verification'}</Text>
        {source === 'cached' ? <Text accessibilityLiveRegion="polite" style={styles.caption}>
          {downloadedAt ? `Last downloaded ${new Date(downloadedAt).toLocaleString()}. ` : 'Download date unavailable. '}
          {catalogLoading ? 'Checking for updates…' : 'Updates could not be checked. Reconnect to check for updates.'}
        </Text> : null}

        <View style={styles.actionRow}>
          <Button mode="contained" buttonColor={saved ? colors.secondary : colors.primary} onPress={() => void toggleSave()} style={styles.primaryButton}>
            {saved ? 'Saved issue' : 'Save issue'}
          </Button>
          <Button mode="outlined" onPress={() => router.push({ pathname: '/companion', params: { issueId: issue.id, question: issue.title, feature: 'explain' } })} style={styles.secondaryButton}>
            Understand this issue
          </Button>
        </View>
        {storageError ? <Text accessibilityRole="alert" style={styles.error}>{storageError}</Text> : null}

        <Card style={styles.card}>
          <Card.Content style={styles.cardContent}>
            <Text variant="titleMedium" style={styles.sectionTitle}>Overview</Text>
            <Text style={styles.bodyText}>{issue.summary}</Text>
            {issue.claims?.length ? <Text style={styles.caption}>Read the individually reviewed claims below for sourced details and check dates.</Text>
              : <Text style={styles.caption}>This is a topic overview. Individual factual claims have not yet been reviewed.</Text>}
            <Button mode="outlined" accessibilityState={{ expanded: showDetail }} onPress={() => setShowDetail((value) => !value)}>
              {showDetail ? 'Show less detail' : 'Explore this topic in more detail'}
            </Button>
            {showDetail ? <View style={{ gap: 12 }}>
              <Text variant="titleSmall">Topics to investigate</Text>
              {issue.subtopics.map((topic) => <Text key={topic} style={styles.listItem}>• {topic}</Text>)}
              <Text variant="titleSmall">Perspectives to consider</Text>
              <Text style={styles.bodyText}>{issue.affectedGroups.join(' · ') || 'No groups are identified in this catalog entry.'}</Text>
              <Text style={styles.caption}>These are research prompts from the catalog, rather than findings about a current proposal. Use the source references and reviewed claims to establish what is happening locally.</Text>
            </View> : null}
          </Card.Content>
        </Card>

        {related?.issueId === issue.id && related.stories.length ? (
          <Card style={styles.card}>
            <Card.Content style={styles.cardContent}>
              <Text variant="titleMedium" style={styles.sectionTitle}>Related Civic News</Text>
              {related.stories.map((story) => (
                <View key={story.id}>
                  <Button mode="outlined" onPress={() => router.push({ pathname: '/story/[id]', params: { id: story.id } })}>{story.title}</Button>
                  <Text style={styles.caption}>{[story.sourceName, formatNewsDate(story.publishedAt)].filter(Boolean).join(' · ')}</Text>
                </View>
              ))}
            </Card.Content>
          </Card>
        ) : null}

        {issue.claims?.length ? (
          <Card style={styles.card}>
            <Card.Content style={styles.cardContent}>
              <Text variant="titleMedium" style={styles.sectionTitle}>Reviewed claims</Text>
              {issue.claims.map((claim) => {
                const status = issueClaimStatus(claim);
                return (
                  <View key={claim.id}>
                    <Text style={styles.bodyText}>{claim.statement}</Text>
                    <Text style={styles.caption}>Source checked {formatNewsDate(claim.verifiedAt)} · {claim.sourceLocation}</Text>
                    {claim.closesOn ? <Text style={styles.caption}>Closes {formatNewsDate(claim.closesOn)}</Text> : null}
                    {status !== 'current' ? <Text style={styles.caption}>
                      {status === 'expired' ? 'Participation closed' : 'Source check due'}
                    </Text> : null}
                    {!claim.participation || status === 'current' ? (
                      <Button mode="text" onPress={() => void Linking.openURL(claim.sourceUrl)}
                        style={styles.sourceButton} labelStyle={styles.linkText}>
                        {claim.participation ? 'Open official participation page' : 'Open official source'}
                      </Button>
                    ) : null}
                  </View>
                );
              })}
            </Card.Content>
          </Card>
        ) : null}

        <Card style={styles.card}>
          <Card.Content style={styles.cardContent}>
            <Text variant="titleMedium" style={styles.sectionTitle}>Questions to investigate</Text>
            {issue.policyQuestions.map((question) => (
              <Text key={question} style={styles.listItem}>• {question}</Text>
            ))}
          </Card.Content>
        </Card>

        <Card style={styles.card}>
          <Card.Content style={styles.cardContent}>
            <Text variant="titleMedium" style={styles.sectionTitle}>Government levels</Text>
            <View style={styles.chipRow}>
              {issue.governmentLevels.length > 0 ? (
                issue.governmentLevels.map((level) => (
                  <Chip key={`${issue.id}-${level}`} compact style={styles.chip} textStyle={styles.chipText}>
                    {level}
                  </Chip>
                ))
              ) : (
                <Text style={styles.absenceText}>No specific government level is assigned in the current catalog.</Text>
              )}
            </View>
          </Card.Content>
        </Card>

        <Card style={styles.card}>
          <Card.Content style={styles.cardContent}>
            <Text variant="titleMedium" style={styles.sectionTitle}>Source references</Text>
            {issue.sources.length > 0 ? (
              issue.sources.map((source) => (
                <Button
                  key={`${issue.id}-${source.name}`}
                  mode="text"
                  onPress={() => void Linking.openURL(source.url)}
                  labelStyle={styles.linkText}
                  style={styles.sourceButton}
                >
                  {source.name}
                </Button>
              ))
            ) : (
              <Text style={styles.absenceText}>No source links have been added for this issue in the current dataset.</Text>
            )}
          </Card.Content>
        </Card>

        <Card style={styles.card}>
          <Card.Content style={styles.cardContent}>
            <Text variant="titleMedium" style={styles.sectionTitle}>Grounding notes</Text>
            <Text style={styles.bodyText}>This catalog provides neutral issue framing, search terms, and source references. It does not claim a legislative outcome, a verified statistic, or an agency responsibility that is not explicitly described in the available sources.</Text>
            <Text style={styles.caption}>Unanswered questions remain visible instead of being treated as facts.</Text>
          </Card.Content>
        </Card>

        <Button
          mode="contained-tonal"
          onPress={() => router.push({ pathname: '/advocacy', params: { issueId: issue.id } })}
          style={styles.draftButton}
        >
          Draft a message to an official
        </Button>

        {relatedTopics.length ? <Card style={styles.card}><Card.Content>
          <Text variant="titleMedium">Continue exploring</Text>
          {relatedTopics.map((topic) => <Button key={topic.id} onPress={() => router.push({ pathname: '/issues/[id]', params: { id: topic.id } })}>{topic.title}</Button>)}
        </Card.Content></Card> : null}

        <Button mode="outlined" onPress={() => router.push('/issues')}>Back to issue browser</Button>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    paddingBottom: 32,
  },
  innerWidth: {
    width: '100%',
    maxWidth: layout.maxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: spacing.md,
    paddingTop: 18,
  },
  emptyState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.background,
    padding: spacing.xl,
  },
  heading: {
    color: colors.text,
    fontWeight: '700',
  },
  error: {
    color: colors.warning,
    lineHeight: 20,
    marginBottom: spacing.md,
  },
  category: {
    marginTop: 8,
    color: colors.primary,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    fontSize: 11,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 12,
    flexWrap: 'wrap',
    marginTop: spacing.lg,
    marginBottom: spacing.lg,
  },
  primaryButton: {
    borderRadius: 12,
    minHeight: 46,
    backgroundColor: colors.primary,
  },
  secondaryButton: {
    borderRadius: 12,
    minHeight: 46,
    borderColor: colors.primary,
  },
  card: {
    marginBottom: spacing.lg,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.card,
  },
  cardContent: {
    padding: spacing.lg,
  },
  sectionTitle: {
    color: colors.text,
    fontWeight: '700',
  },
  bodyText: {
    marginTop: 10,
    lineHeight: 22,
    color: colors.textSoft,
  },
  listItem: {
    marginTop: 10,
    lineHeight: 22,
    color: colors.textSoft,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 12,
    gap: 8,
  },
  chip: {
    backgroundColor: colors.successSoft,
    borderRadius: 999,
  },
  chipText: {
    color: colors.success,
    fontWeight: '600',
    fontSize: 11,
  },
  sourceButton: {
    alignItems: 'flex-start',
    marginTop: 8,
  },
  linkText: {
    color: colors.primary,
    fontWeight: '600',
    textAlign: 'left',
  },
  caption: {
    marginTop: 12,
    color: colors.muted,
    lineHeight: 20,
  },
  absenceText: {
    marginTop: 10,
    color: colors.muted,
    lineHeight: 20,
  },
  draftButton: {
    borderRadius: 12,
    minHeight: 46,
    marginBottom: spacing.md,
  },
  backLink: {
    color: colors.primary,
    textAlign: 'center',
    marginBottom: 24,
    fontWeight: '700',
  },
});
