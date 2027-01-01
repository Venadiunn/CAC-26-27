import { useAuth } from '../lib/auth-context';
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
import { c, CivicTitle, Headline } from '../components/CivicLayout';
import { colors, dashboard as d } from '../theme';
import type { AiResponseDetails as Details, Article } from '../types';

export default function CompanionScreen() {
  const { session } = useAuth();
  return <CompanionContent key={session?.user.id ?? 'guest'} />;
}

function CompanionContent() {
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
          <Text style={c.label}>Issue guide</Text>
          <Headline>{catalogIssue?.title ?? 'Civic companion'}</Headline>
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
        <CivicTitle label="VOICE Pulse" title={feature === 'explain' ? 'Understand this issue' : 'Civic companion'} />
        <Text style={styles.subtitle}>
          {feature === 'explain' ? 'Explore the issue context, trade-offs, and questions that need verification.' : 'Ask plain-language questions about civic processes and local issues.'}
        </Text>
        <Text style={[styles.caution, c.center]}>{aiNotice}</Text>

        {article || issue ? (
          <Card style={styles.card}>
            <Card.Content style={styles.cardContent}>
              <Text style={c.label}>Current context</Text>
              <Headline compact>{article?.title ?? issue?.title ?? 'General civic issue'}</Headline>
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
          contentStyle={{ minHeight: 74, maxHeight: 180 }}
        />

        <DetailSelector value={detailLevel} onChange={setDetailLevel} disabled={loading} />
        <Button mode="contained" buttonColor={d.red} loading={loading} disabled={loading} onPress={() => void handleSubmit()} style={styles.primaryButton}>
          {loading ? 'Thinking…' : responseLabel === 'AI unavailable' ? 'Retry explanation' : feature === 'explain' ? 'Explain this issue' : 'Ask VOICE'}
        </Button>

        <Card style={styles.responseCard}>
          <Card.Content style={styles.cardContent}>
            <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.cardTitle}>
              {loading ? 'Working on your question…' : responseLabel || 'Response'}
            </Text>
            {responseSections.length > 0 ? responseSections.map((section) => (
              <View key={section.title} style={styles.responseSection}>
                <Text accessibilityRole="header" style={styles.responseSectionTitle}>{section.title}</Text>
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
  container: c.page,
  content: { paddingBottom: 36 },
  innerWidth: c.reader,
  subtitle: { ...c.summary, textAlign: 'center' },
  card: c.panel,
  cardContent: c.content,
  cardTitle: d.section,
  cardText: { color: colors.text, lineHeight: 24 },
  linkText: { color: d.icon },
  input: { borderRadius: d.radius },
  caution: d.caption,
  primaryButton: { borderRadius: 8 },
  secondaryButton: { borderRadius: 8 },
  responseCard: { ...c.panel, ...c.rule },
  responseSection: { gap: 8, borderTopWidth: 1, borderTopColor: d.stroke, paddingTop: 12 },
  responseSectionTitle: { ...d.section, color: d.icon, fontSize: 17 },
  followupActions: c.actions,
});
