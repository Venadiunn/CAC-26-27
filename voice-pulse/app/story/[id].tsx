import { useAuth } from '../../lib/auth-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, ScrollView, StyleSheet, View } from 'react-native';
import { Button, Card, Text } from '../../components/ui';
import { c, Headline } from '../../components/CivicLayout';
import BackButton from '../../components/BackButton';
import AiResponseDetails from '../../components/AiResponseDetails';
import FormattedAiResponse from '../../components/FormattedAiResponse';
import DetailSelector from '../../components/DetailSelector';
import type { DetailLevel } from '../../lib/ai-detail';
import { getSavedArticles, removeSavedArticle, saveArticle } from '../../lib/storage';
import { aiMode, aiNotice, generateArticleSummary, liveAiEnabled, type ArticleSummary } from '../../services/ai';
import AccountGate from '../../components/AccountGate';
import { formatNewsDate, getArticleById, getCachedNews } from '../../services/news';
import { ApiError } from '../../services/client-api';
import { useIssueCatalog } from '../../services/issue-catalog';
import { colors, dashboard as d } from '../../theme';
import type { Article } from '../../types';

export default function StoryDetailScreen() {
  const { session } = useAuth();
  return <StoryContent key={session?.user.id ?? 'guest'} />;
}

function StoryContent() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { records } = useIssueCatalog();
  const [article, setArticle] = useState<Article | null>(null);
  const [summary, setSummary] = useState<ArticleSummary | null>(null);
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(true);
  const [summarizing, setSummarizing] = useState(false);
  const [current, setCurrent] = useState(false);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [detailLevel, setDetailLevel] = useState<DetailLevel>('standard');

  useEffect(() => {
    let active = true;
    // Clear state for the new asynchronous load so stale records are not shown as current.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setArticle(null);
    setSummary(null);
    setError('');
    setLoading(true);
    void (async () => {
      const savedArticles = await getSavedArticles<Article>();
      const local = savedArticles.find((item) => item.id === id);
      try {
        const selected = id ? await getArticleById(id) : undefined;
        if (!active) return;
        setArticle(selected ?? null);
        setCurrent(Boolean(selected));
      } catch (cause) {
        if (!active) return;
        const restricted = cause instanceof ApiError && (cause.status === 401 || cause.status === 403);
        const cached = restricted ? undefined : local ?? (await getCachedNews(cause))?.articles.find((item) => item.id === id);
        if (!active) return;
        setArticle(cached ?? null);
        setCurrent(false);
        setError(cached ? 'Showing the last available copy.' : 'The story is temporarily unavailable.');
      } finally {
        if (active) {
          setSaved(Boolean(local));
          setLoading(false);
        }
      }
    })();
    return () => { active = false; };
  }, [id, reload]);

  if (!article) {
    return (
      <View style={styles.emptyState}>
        <BackButton />
        <Text variant="headlineMedium">{loading ? 'Loading story…' : error || 'Story not found'}</Text>
        {error ? <Button onPress={() => setReload((value) => value + 1)}>Try again</Button> : null}
        {saved && !loading && id ? <Button onPress={() => {
          void removeSavedArticle<Article>((item) => item.id === id)
            .then(() => setSaved(false)).catch(() => setError('Could not remove the saved story.'));
        }}>Remove saved story</Button> : null}
      </View>
    );
  }

  const toggleSave = async () => {
    try {
      if (saved) await removeSavedArticle<Article>((item) => item.id === article.id);
      else await saveArticle(article);
      setSaved(!saved);
    } catch {
      setError('Could not update the saved story.');
    }
  };
  const summarize = async () => {
    setSummarizing(true);
    setSummary(null);
    setError('');
    try {
      setSummary(await generateArticleSummary(article.id, detailLevel));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not summarize this story.');
    } finally {
      setSummarizing(false);
    }
  };
  const date = formatNewsDate(article.publishedAt);
  const canSummarize = liveAiEnabled && current && (aiMode === 'fixture' || Boolean(article.evidence?.length));
  const relatedIssues = current ? records.filter(({ id }) => article.relatedIssueIds?.includes(id)) : [];

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.innerWidth}>
        <BackButton />
        <Text style={c.label}>{article.sourceName}</Text>
        <Headline>{article.title}</Headline>
        <Text style={c.summary}>{date ?? 'Publication date unavailable'}</Text>
        {article.tags.length ? <Text style={styles.meta}>{article.tags.join(' · ')}</Text> : null}
        {article.governingBody ? <Text style={styles.meta}>{article.governingBody}</Text> : null}
        {article.eventDate ? <Text style={styles.meta}>Event date · {formatNewsDate(article.eventDate)}</Text> : null}
        {article.sourceCheckedAt ? <Text style={styles.meta}>Source checked · {formatNewsDate(article.sourceCheckedAt)}</Text> : null}
        {error ? <Text accessibilityRole="alert" style={styles.caption}>{error}</Text> : null}
        {!current && <Button onPress={() => setReload(value => value + 1)}>Retry loading story</Button>}

        <View style={styles.actionRow}>
          <Button mode="contained" buttonColor={saved ? d.red : d.navy} onPress={() => void toggleSave()} style={styles.primaryButton}>
            {saved ? 'Saved' : 'Save article'}
          </Button>
          <Button mode="outlined" onPress={() => void Linking.openURL(article.canonicalUrl || article.sourceUrl)
            .catch(() => setError('Could not open the publisher link.'))} style={styles.secondaryButton}>
            Original source
          </Button>
        </View>

        {article.supportingSources?.map((source) => (
          <Button key={source.url} onPress={() => void Linking.openURL(source.url)
            .catch(() => setError('Could not open the supporting source.'))}>{source.title}</Button>
        ))}

        {article.summary ? <Card style={[styles.card, c.rule]}>
          <Card.Content style={styles.cardContent}>
            <Text accessibilityRole="header" style={styles.sectionTitle}>Summary</Text>
            <Text style={styles.bodyText}>{article.summary}</Text>
            {article.keyPoints?.length ? <>
              <Text variant="titleSmall" style={styles.bodyText}>Key details</Text>
              {article.keyPoints.map((point) => <Text key={point} style={styles.listItem}>• {point}</Text>)}
            </> : null}
            <Text style={styles.caption}>VOICE Pulse editorial summary based on the linked source. This is not an independent verification of every publisher claim. Check the original for changes, deadlines and eligibility.</Text>
          </Card.Content>
        </Card> : null}

        {relatedIssues.length ? (
          <Card style={styles.card}>
            <Card.Content style={styles.cardContent}>
              <Text accessibilityRole="header" style={styles.sectionTitle}>Related issues</Text>
              {relatedIssues.map((issue) => (
                <Button key={issue.id} mode="outlined" onPress={() => router.push({ pathname: '/issues/[id]', params: { id: issue.id } })}>{issue.title}</Button>
              ))}
            </Card.Content>
          </Card>
        ) : null}

        {article.evidence?.length ? <Card style={styles.card}>
          <Card.Content style={styles.cardContent}>
            <Text accessibilityRole="header" style={styles.sectionTitle}>Reviewed source excerpts</Text>
            {article.evidence.map((span) => (
              <Text key={span.kind + span.start} style={styles.bodyText}>{span.text}</Text>
            ))}
          </Card.Content>
        </Card> : <Text style={styles.caption}>Open the publisher link for the full story.</Text>}

        {canSummarize ? (
          <AccountGate feature="AI summaries">
            <Text style={styles.caption}>{aiNotice}</Text>
            <DetailSelector value={detailLevel} onChange={setDetailLevel} disabled={summarizing} />
            <Button mode="contained-tonal" loading={summarizing} disabled={summarizing} onPress={() => void summarize()} style={styles.summaryButton}>
              Generate AI summary
            </Button>
          </AccountGate>
        ) : null}

        {summary ? (
          <Card style={styles.card}>
            <Card.Content style={styles.cardContent}>
              <Text accessibilityRole="header" style={styles.sectionTitle}>AI-generated summary</Text>
              <FormattedAiResponse text={summary.overview} />
              <FormattedAiResponse text={summary.bullets.map((bullet) => `- ${bullet}`).join('\n')} />
              <Text style={styles.caption}>{summary.caution}</Text>
              <AiResponseDetails result={summary} key={summary.requestId ?? summary.overview} />
            </Card.Content>
          </Card>
        ) : null}

        {canSummarize ? <View style={styles.footerRow}>
          <Button
            mode="contained"
            onPress={() => router.push({ pathname: '/companion', params: { articleId: article.id, question: article.title } })}
            style={styles.primaryButton}
          >
            Ask AI about this article
          </Button>
        </View> : null}

        <Button mode="contained" buttonColor={d.red} onPress={() => router.push({ pathname: '/advocacy', params: current ? { articleId: article.id } : undefined })}>Create an advocacy message</Button>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: c.page,
  content: { paddingBottom: 32 },
  innerWidth: c.reader,
  emptyState: { ...c.page, justifyContent: 'center', alignItems: 'center', padding: 24 },
  error: { color: colors.danger, lineHeight: 22 },
  actionRow: c.actions,
  primaryButton: { borderRadius: 8 },
  secondaryButton: { borderRadius: 8 },
  card: c.panel,
  cardContent: c.content,
  sectionTitle: d.section,
  bodyText: { color: colors.text, lineHeight: 25 },
  listItem: { color: colors.textSoft, lineHeight: 23 },
  caption: d.caption,
  meta: d.caption,
  summaryButton: { borderRadius: 8 },
  footerRow: { marginTop: 8 },
});
