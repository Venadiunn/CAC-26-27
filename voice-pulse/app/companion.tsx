import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Button, Card, Text, TextInput } from '../components/ui';
import BackButton from '../components/BackButton';
import AccountGate from '../components/AccountGate';
import AiResponseDetails from '../components/AiResponseDetails';
import DetailSelector from '../components/DetailSelector';
import FormattedAiResponse from '../components/FormattedAiResponse';
import type { DetailLevel } from '../lib/ai-detail';
import { aiNotice, askCompanion, explainIssue, generateArticleSummary, liveAiEnabled } from '../services/ai';
import { useIssueCatalog } from '../services/issue-catalog';
import { getArticleById } from '../services/news';
import { colors, layout, radii, shadows, spacing } from '../theme';
import type { AiResponseDetails as Details, Article } from '../types';

export default function CompanionScreen() {
  const router = useRouter();
  const { articleId, issueId, question, feature } = useLocalSearchParams<{ articleId?: string; issueId?: string; question?: string; feature?: string }>();
  const [draft, setDraft] = useState(question ?? 'How does a bill become law in Missouri?');
  const [response, setResponse] = useState('');
  const [responseLabel, setResponseLabel] = useState('');
  const [responseSections, setResponseSections] = useState<{ title: string; content: string }[]>([]);
  const [responseCaution, setResponseCaution] = useState('');
  const [responseDetails, setResponseDetails] = useState<Details | null>(null);
  const [loading, setLoading] = useState(false);
  const [detailLevel, setDetailLevel] = useState<DetailLevel>('standard');
  const [article, setArticle] = useState<Article | null>(null);
  const { records } = useIssueCatalog();
  const issue = records.find((record) => record.id === issueId);

  useEffect(() => {
    let active = true;
    // Clear state for the new asynchronous load so stale records are not shown as current.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setArticle(null);
    if (articleId) {
      void getArticleById(articleId).then((selected) => {
        if (active) setArticle(selected ?? null);
      }).catch(() => undefined);
    }
    return () => { active = false; };
  }, [articleId]);

  useEffect(() => {
    if (issue && !question) {
      // Initialize the editable draft when asynchronous issue context becomes available.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setDraft((previous) => previous === 'How does a bill become law in Missouri?'
        ? `What should I know about ${issue.title}?` : previous);
    }
  }, [issue, question]);

  if (!liveAiEnabled) {
    const catalogIssue = issue;
    return (
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        <View style={styles.innerWidth}>
          <BackButton />
          <Text variant="headlineSmall" style={styles.heading}>{catalogIssue?.title ?? 'Civic companion'}</Text>
          <Text style={styles.subtitle}>{catalogIssue?.summary ?? 'Browse the issue catalog for civic background and questions to investigate.'}</Text>
          {catalogIssue ? (
            <Card style={styles.card}>
              <Card.Content style={styles.cardContent}>
                <Text variant="titleMedium" style={styles.cardTitle}>Questions to investigate</Text>
                {catalogIssue.policyQuestions.map((item) => (
                  <Text key={item} style={styles.cardText}>{item}</Text>
                ))}
              </Card.Content>
            </Card>
          ) : null}
          <Button mode="outlined" onPress={() => router.push(catalogIssue ? { pathname: '/issues/[id]', params: { id: catalogIssue.id } } : '/issues')} style={styles.secondaryButton}>
            {catalogIssue ? 'See issue details and source references' : 'Browse issues'}
          </Button>
          <Text style={styles.caution}>Live AI explanations are unavailable in this build.</Text>
        </View>
      </ScrollView>
    );
  }

  const handleSubmit = async () => {
    if (!draft.trim()) {
      return;
    }

    setLoading(true);
    setResponse('');
    setResponseSections([]);
    setResponseCaution('');
    setResponseDetails(null);
    try {
      if (feature === 'explain' && issue) {
        const explanation = await explainIssue(issue.id, draft, detailLevel);
        setResponseSections(explanation.sections);
        setResponseCaution(explanation.caution);
        setResponseDetails(explanation);
        setResponseLabel(explanation.grounding === 'insufficient' ? 'Catalog overview' : 'AI issue explanation');
        return;
      }

      const answer = await askCompanion(draft, { articleId, issueId }, detailLevel);
      setResponse(answer.answer);
      setResponseDetails(answer);
      setResponseLabel(answer.grounding === 'insufficient' ? 'Source check' : 'AI response');
    } catch (error) {
      setResponse(error instanceof Error ? error.message : 'The companion could not answer right now. You can still explore the issue sources below.');
      setResponseLabel('AI unavailable');
    } finally {
      setLoading(false);
    }
  };

  const handleArticleSummary = async (id: string) => {
    setLoading(true);
    setResponseDetails(null);
    setResponseSections([]);
    setResponseCaution('');
    try {
      const summary = await generateArticleSummary(id, detailLevel);
      setResponse([summary.overview, ...summary.bullets.map((item) => `• ${item}`)].join('\n\n'));
      setResponseCaution(summary.caution);
      setResponseDetails(summary);
      setResponseLabel('Article summary');
    } catch (error) {
      setResponse(error instanceof Error ? error.message : 'Could not summarize this story.');
      setResponseLabel('AI unavailable');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AccountGate feature={feature === 'explain' ? 'the Issue Explainer' : 'Companion'} fill enabled={liveAiEnabled}
      returnTo={`/companion?${new URLSearchParams({ ...(issueId ? { issueId } : {}), ...(articleId ? { articleId } : {}), ...(feature ? { feature } : {}) }).toString()}`}>
    <ScrollView style={styles.container} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.innerWidth}>
        <BackButton />
        <Text variant="headlineSmall" style={styles.heading}>{feature === 'explain' ? 'Understand this issue' : 'Civic companion'}</Text>
        <Text style={styles.subtitle}>
          {feature === 'explain' ? 'Explore the issue context, trade-offs, and questions that need verification.' : 'Ask plain-language questions about civic processes and local issues.'}
        </Text>
        <Text style={styles.caution}>{aiNotice}</Text>

        {article || issue ? (
          <Card style={styles.card}>
            <Card.Content style={styles.cardContent}>
              <Text variant="titleMedium" style={styles.cardTitle}>Current context</Text>
              <Text style={styles.cardText}>{article?.title ?? issue?.title ?? 'General civic issue'}</Text>
              {article ? (
                <Button
                  mode="text"
                  disabled={loading}
                  onPress={() => void handleArticleSummary(article.id)}
                  labelStyle={styles.linkText}
                >
                  Generate summary context
                </Button>
              ) : issue ? (
                <Button
                  mode="text"
                  onPress={() => {
                    setResponseSections([]);
                    setResponseCaution('');
                    setResponseDetails(null);
                    setResponse(issue.summary);
                    setResponseLabel('Issue catalog');
                  }}
                  labelStyle={styles.linkText}
                >
                  Show issue summary
                </Button>
              ) : null}
            </Card.Content>
          </Card>
        ) : null}

        <TextInput
          label="Ask a civic question"
          value={draft}
          onChangeText={setDraft}
          maxLength={2_000}
          multiline
          mode="outlined"
          style={styles.input}
        />

        <DetailSelector value={detailLevel} onChange={setDetailLevel} disabled={loading} />
        <Button mode="contained" loading={loading} disabled={loading} onPress={() => void handleSubmit()} style={styles.primaryButton}>
          {loading ? 'Thinking…' : responseLabel === 'AI unavailable' ? 'Retry explanation' : feature === 'explain' ? 'Explain this issue' : 'Ask VOICE'}
        </Button>

        <Card style={styles.responseCard}>
          <Card.Content style={styles.cardContent}>
            <Text variant="titleMedium" style={styles.cardTitle}>Response</Text>
            {responseLabel ? <Text style={styles.responseLabel}>{responseLabel}</Text> : null}
            {responseSections.length > 0 ? responseSections.map((section) => (
              <View key={section.title} style={styles.responseSection}>
                <Text style={styles.responseSectionTitle}>{section.title}</Text>
                <FormattedAiResponse text={section.content} />
              </View>
            )) : <FormattedAiResponse text={response || 'Your answer will appear here.'} />}
            {responseCaution ? <Text style={styles.caution}>{responseCaution}</Text> : null}
            {responseDetails ? <AiResponseDetails result={responseDetails} key={responseDetails.requestId ?? responseLabel} /> : null}
          </Card.Content>
        </Card>

        {feature === 'explain' && issue && responseSections.length > 0 ? (
          <View style={styles.followupActions}>
            <Button mode="contained" onPress={() => router.push({ pathname: '/advocacy', params: { issueId: issue.id } })} style={styles.primaryButton}>
              Draft a message
            </Button>
            <Button mode="outlined" onPress={() => router.push({ pathname: '/issues/[id]', params: { id: issue.id } })} style={styles.secondaryButton}>
              Return to issue
            </Button>
          </View>
        ) : null}
      </View>
    </ScrollView>
    </AccountGate>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  innerWidth: {
    width: '100%',
    maxWidth: layout.maxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: spacing.md,
    paddingBottom: 32,
    paddingTop: 18,
  },
  content: {
    paddingBottom: 32,
  },
  heading: {
    color: colors.text,
    fontWeight: '700',
  },
  subtitle: {
    marginTop: 6,
    marginBottom: spacing.lg,
    color: colors.textSoft,
    lineHeight: 22,
  },
  card: {
    marginBottom: spacing.lg,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    ...shadows.card,
  },
  cardContent: {
    padding: spacing.lg,
  },
  cardTitle: {
    color: colors.text,
    fontWeight: '700',
  },
  cardText: {
    marginTop: 8,
    color: colors.textSoft,
    lineHeight: 22,
  },
  linkText: {
    color: colors.primary,
    fontWeight: '600',
  },
  input: {
    marginBottom: spacing.md,
    minHeight: 100,
    backgroundColor: colors.surface,
  },
  responseSection: {
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  responseSectionTitle: {
    color: colors.text,
    fontWeight: '700',
  },
  caution: {
    color: colors.muted,
    lineHeight: 20,
    fontSize: 13,
    marginTop: spacing.md,
  },
  followupActions: {
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  primaryButton: {
    borderRadius: radii.md,
    minHeight: 48,
    backgroundColor: colors.primary,
  },
  secondaryButton: {
    minHeight: 46,
    borderColor: colors.primary,
  },
  responseCard: {
    marginTop: spacing.md,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    ...shadows.card,
  },
  responseText: {
    marginTop: 12,
    lineHeight: 22,
    color: colors.textSoft,
  },
  responseLabel: {
    alignSelf: 'flex-start',
    marginTop: spacing.sm,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: radii.sm,
    overflow: 'hidden',
    color: colors.primaryStrong,
    backgroundColor: colors.surfaceAlt,
    fontSize: 11,
    fontWeight: '700',
  },
});
