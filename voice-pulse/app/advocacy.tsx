import { useLocalSearchParams, useRouter } from 'expo-router';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { Share, ScrollView, StyleSheet, View } from 'react-native';
import { Button, Card, Chip, Text, TextInput } from '../components/ui';
import { Copy, Sparkles } from 'lucide-react-native';
import { getSavedDrafts, removeDraft, saveDraft, updateDraft } from '../lib/storage';
import BackButton from '../components/BackButton';
import AccountGate from '../components/AccountGate';
import AiResponseDetails from '../components/AiResponseDetails';
import { aiNotice, generateAdvocacyDraft, liveAiEnabled } from '../services/ai';
import { useIssueCatalog } from '../services/issue-catalog';
import { getOfficials } from '../services/officials';
import { useAuth } from '../lib/auth-context';
import { c, CivicTitle, useColumns } from '../components/CivicLayout';
import { colors, dashboard as d } from '../theme';
import type { GenerateAdvocacyResponse, Official } from '../types';

export default function AdvocacyScreen() {
  const { session } = useAuth();
  const { draftId } = useLocalSearchParams<{ draftId?: string }>();
  return <MessageEditor key={JSON.stringify([session?.user.id, draftId])} draftId={draftId} />;
}

function MessageEditor({ draftId }: { draftId?: string }) {
  const router = useRouter();
  const openedDraft = useRef(false);
  const { issueId, articleId, officialId } = useLocalSearchParams<{ issueId?: string; articleId?: string; officialId?: string }>();
  const wide = useColumns();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const columnTop = useRef(0);
  const editorTop = useRef(0);
  const { records } = useIssueCatalog();
  const issue = records.find((record) => record.id === issueId);
  const { session, loading: authLoading, syncing } = useAuth();
  const [officials, setOfficials] = useState<Pick<Official, 'id' | 'fullName' | 'officeTitle' | 'jurisdiction' | 'email' | 'sourceUrl'>[]>([]);
  const [selectedOfficial, setSelectedOfficial] = useState(officialId ?? '');
  const [officialQuery, setOfficialQuery] = useState('');
  const [personalPerspective, setPersonalPerspective] = useState('');
  const [requestedAction, setRequestedAction] = useState('');
  const [tone, setTone] = useState<'professional' | 'persuasive' | 'concise' | 'community-focused'>('professional');
  const [subject, setSubject] = useState('Student priorities on local civic issues');
  const [body, setBody] = useState('');
  const issueTemplate = useRef({ subject: 'Student priorities on local civic issues', body: '' });
  const [drafts, setDrafts] = useState<{ id: string; subject: string; body: string; createdAt: string; issueId?: string | null }[]>([]);
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [saveMessage, setSaveMessage] = useState('');
  const [generationMessage, setGenerationMessage] = useState('');
  const [generating, setGenerating] = useState(false);
  const [generationResult, setGenerationResult] = useState<GenerateAdvocacyResponse | null>(null);

  useEffect(() => {
    if (authLoading || syncing) {
      return;
    }

    let active = true;
    // Clear state for the new asynchronous load so stale records are not shown as current.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDrafts([]);
    setLoadError('');
    void Promise.all([
      getOfficials(),
      getSavedDrafts<{ id: string; subject: string; body: string; createdAt: string; issueId?: string | null }>(),
    ]).then(([items, saved]) => {
      if (active) {
        setOfficials(items.map((item) => ({
          id: item.id,
          fullName: item.fullName,
          officeTitle: item.officeTitle,
          jurisdiction: item.jurisdiction,
          email: item.email,
          sourceUrl: item.sourceUrl,
        })));
        setSelectedOfficial((current) => items.some((item) => item.id === current) ? current : '');
        setDrafts(saved);
        if (draftId && !openedDraft.current) {
          openedDraft.current = true;
          const draft = saved.find(item => item.id === draftId);
          if (!draft) {
            setLoadError('This draft is no longer available. Choose another saved draft below.');
          } else {
            setEditingDraftId(draft.id);
            setSubject(draft.subject);
            setBody(draft.body);
            requestAnimationFrame(() => scroll.current?.scrollTo({ y: columnTop.current + editorTop.current, animated: false }));
          }
        }
      }
    }).catch((error: unknown) => {
      if (active) {
        setLoadError(error instanceof Error ? error.message : 'Could not load advocacy data.');
      }
    });
    return () => {
      active = false;
    };
  }, [session?.user.id, authLoading, syncing, draftId]);

  useEffect(() => {
    if (!issue || draftId) {
      return;
    }

    const previous = issueTemplate.current;
    const next = {
      subject: `Student perspective on ${issue.title}`,
      body: [
        'Dear [Official Name],',
        '',
        `I am writing to express concern about ${issue.title}.`,
        issue.summary,
        '',
        'I believe this topic deserves thoughtful attention, clear public information, and opportunities for residents to participate in decisions affecting the issue.',
        '',
        'Thank you for your time and service.',
      ].join('\n'),
    };
    setSubject((current) => current === previous.subject ? next.subject : current);
    setBody((current) => current === previous.body ? next.body : current);
    issueTemplate.current = next;
  }, [issue, draftId]);

  const handleGenerate = async (useAi: boolean) => {
    setSaveError('');
    setSaveMessage('');
    setGenerationMessage('');
    setGenerationResult(null);
    const recipient = officials.find((official) => official.id === selectedOfficial);
    if (!useAi) {
      const topic = issue?.title ?? '[your issue]';
      const introductions = {
        professional: `I am writing to share my perspective on ${topic}.`,
        persuasive: `I hope your office will give ${topic} prompt consideration.`,
        concise: `I have a brief request about ${topic}.`,
        'community-focused': `I would like to share a community concern about ${topic}.`,
      };
      setSubject(`Community perspective on ${topic}`);
      setBody([
        `Dear ${recipient?.fullName ?? '[office or official]'},`,
        introductions[tone],
        `My concern: ${personalPerspective.trim() || '[describe your concern]'}`,
        `My request: ${requestedAction.trim() || '[describe the action you would like the office to consider]'}`,
        'Thank you for your time.',
      ].join('\n\n'));
      setGenerationMessage('Template filled in. Review the recipient and edit the message before copying or saving.');
      return;
    }

    setGenerating(true);
    try {
      const draft = await generateAdvocacyDraft({
        issueId,
        articleId,
        officialId: selectedOfficial || undefined,
        personalPerspective,
        requestedAction,
        tone,
      });
      setSubject(draft.subject);
      setBody(recipient ? draft.body.replace('Dear [office or official],', `Dear ${recipient.fullName},`) : draft.body);
      setGenerationResult(draft);
      setGenerationMessage('Review the draft and edit it to match your views.');
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Could not generate the draft.');
    } finally {
      setGenerating(false);
    }
  };

  const handleCopy = async () => {
    setSaveError('');
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(body);
      } else {
        await Share.share({ message: body });
      }
      setSaveMessage('Message copied or shared.');
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Could not copy the message.');
    }
  };

  const handleSave = async () => {
    setSaveError('');
    setSaveMessage('');
    const existingDraft = drafts.find((draft) => draft.id === editingDraftId);
    const item = {
      id: editingDraftId ?? `${Date.now()}`,
      subject: subject || 'Untitled draft',
      body: body || 'No message body yet.',
      createdAt: existingDraft?.createdAt ?? new Date().toISOString(),
      issueId: existingDraft ? existingDraft.issueId ?? null : issueId ?? null,
    };

    try {
      if (editingDraftId) {
        await updateDraft(item);
      } else {
        await saveDraft(item);
      }
      const saved = await getSavedDrafts<typeof item>();
      setDrafts(saved);
      setEditingDraftId(null);
      setSaveMessage('Draft saved. You can return to it from this screen or Saved.');
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Could not save this draft.');
    }
  };

  const handleDelete = async (draftId: string) => {
    setSaveError('');
    setSaveMessage('');
    try {
      await removeDraft<{ id: string }>((draft) => draft.id === draftId);
      const saved = await getSavedDrafts<{ id: string; subject: string; body: string; createdAt: string; issueId?: string | null }>();
      setDrafts(saved);
      if (editingDraftId === draftId) {
        setEditingDraftId(null);
        setSubject('');
        setBody('');
      }
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Could not delete this draft.');
    }
  };

  const recipient = officials.find(item => item.id === selectedOfficial);
  const matches = officials.filter(item => [item.fullName, item.officeTitle, item.jurisdiction].join(' ')
    .toLowerCase().includes(officialQuery.trim().toLowerCase()));
  const returnParams = new URLSearchParams({ ...(issueId && { issueId }), ...(articleId && { articleId }),
    ...(editingDraftId && { draftId: editingDraftId }), ...(selectedOfficial && { officialId: selectedOfficial }) }).toString();
  return (
    <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" style={styles.container} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.innerWidth}>
        <BackButton />
        <CivicTitle title="Advocacy" label="Message editor" />
        <Text style={styles.subtitle}>Choose an office, write your message and review it before sharing. Nothing is sent automatically.</Text>
        {liveAiEnabled ? <Text style={styles.subtitle}>{aiNotice}</Text> : null}
        {loadError ? <Text accessibilityRole="alert" style={styles.error}>{loadError}</Text> : null}

        {issue ? (
          <Card style={styles.issueContextCard}>
            <Card.Content style={styles.cardContent}>
              <Text style={styles.contextKicker}>MESSAGE ABOUT</Text>
              <Text style={styles.issueContextTitle}>{issue.title}</Text>
              <Text numberOfLines={3} style={styles.issueContextSummary}>{issue.summary}</Text>
              <Button mode="text" onPress={() => router.push('/issues')} style={styles.changeIssueButton}>
                Choose another issue
              </Button>
            </Card.Content>
          </Card>
        ) : null}

        <View onLayout={({ nativeEvent }) => { columnTop.current = nativeEvent.layout.y; }} style={[styles.columns, wide && styles.sideBySide]}>
          <View style={[styles.column, wide && c.grow]}>
            <Card style={[styles.card, c.rule]}>
              <Card.Content style={styles.cardContent}>
                <Text style={c.label}>Step 1 · Recipient</Text>
                <Text accessibilityRole="header" style={d.section}>Target office</Text>
                {recipient ? <>
                  <Text style={styles.selectedOffice}>{recipient.fullName}</Text>
                  <Text style={styles.officeDetails}>{recipient.officeTitle} · {recipient.jurisdiction}</Text>
                  <Button onPress={() => setSelectedOfficial('')}>Clear recipient</Button>
                </> : <Text style={styles.officeDetails}>A recipient is optional. Search by name, office or district.</Text>}
                <TextInput
                  label={recipient ? 'Find another official' : 'Find an official'}
                  value={officialQuery}
                  onChangeText={setOfficialQuery}
                  mode="outlined"
                  autoCapitalize="words"
                  placeholder="Name, office or district"
                  style={styles.officialSearch}
                />
                {officialQuery.trim() ? (
                  matches
                    .slice(0, 8)
                    .map((official) => (
                      <Button
                        key={official.id}
                        mode={selectedOfficial === official.id ? 'contained' : 'text'}
                        onPress={() => { setSelectedOfficial(official.id); setOfficialQuery(''); }}
                        style={styles.choiceButton}
                        labelStyle={[styles.choiceButtonLabel, selectedOfficial === official.id && c.white]}
                      >
                        {official.fullName} · {official.jurisdiction} · {official.officeTitle}
                      </Button>
                    ))
                ) : null}
                {officialQuery.trim() && !matches.length ? (
                  <Text style={styles.empty}>No officials match that search.</Text>
                ) : null}
              </Card.Content>
            </Card>
            <View style={[c.panel, c.content]}>
              <Text style={c.label}>Step 2 · Your perspective</Text>
              <Text accessibilityRole="header" style={d.section}>Shape your message</Text>
              <TextInput
                label="What concerns you about this issue?"
                value={personalPerspective}
                maxLength={900}
                onChangeText={setPersonalPerspective}
                mode="outlined"
                multiline
                contentStyle={{ minHeight: 72 }}
                style={styles.input}
              />
              <TextInput
                label="What would you like the official to consider?"
                value={requestedAction}
                maxLength={900}
                onChangeText={setRequestedAction}
                mode="outlined"
                multiline
                contentStyle={{ minHeight: 72 }}
                style={styles.input}
              />

              <Text style={styles.sectionLabel}>Message tone</Text>
              <View style={styles.toneRow}>
                {([
                  ['professional', 'Professional'],
                  ['persuasive', 'Persuasive'],
                  ['concise', 'Concise'],
                  ['community-focused', 'Community-focused'],
                ] as const).map(([value, label]) => (
                  <Chip
                    key={value}
                    selected={tone === value}
                    showSelectedCheck={false}
                    onPress={() => setTone(value)}
                    style={[styles.toneChip, tone === value && styles.toneChipSelected]}
                    textStyle={[styles.toneText, tone === value && styles.toneTextSelected]}
                  >
                    {label}
                  </Chip>
                ))}
              </View>
              <Text style={d.caption}>Filling a template or generating a draft replaces the current subject and body.</Text>
              <AccountGate feature="AI drafts" enabled={liveAiEnabled} returnTo={returnParams ? `/advocacy?${returnParams}` : '/advocacy'}>
              <Button
                mode="contained"
                icon={liveAiEnabled ? ({ size, color }) => <Sparkles size={size} color={color} /> : undefined}
                contentStyle={styles.iconLabelContent}
                loading={generating}
                disabled={generating}
                onPress={() => void handleGenerate(liveAiEnabled)}
                style={styles.primaryButton}
              >
                {liveAiEnabled ? (generating ? 'Generating message…' : 'Generate AI draft') : 'Fill message template'}
              </Button>
              </AccountGate>
              {liveAiEnabled ? <Button mode="text" disabled={generating} onPress={() => void handleGenerate(false)}>Fill message template</Button> : null}
              {generationResult ? <AiResponseDetails result={generationResult} key={generationResult.requestId ?? generationResult.body} /> : null}
            </View>
          </View>
          <View onLayout={({ nativeEvent }) => { editorTop.current = nativeEvent.layout.y; }}
            style={[styles.column, wide && c.grow]}>
            <View style={[c.panel, c.content, styles.editor]}>
              <Text style={c.label}>Step 3 · Review</Text>
              <Text accessibilityRole="header" style={d.section}>{editingDraftId ? 'Edit saved draft' : 'Your message'}</Text>
              <TextInput label="Subject" value={subject} onChangeText={setSubject} mode="outlined" style={styles.input} />

              <TextInput
                label="Message body"
                value={body}
                onChangeText={setBody}
                multiline
                mode="outlined"
                style={styles.input}
                contentStyle={{ minHeight: 230 }}
              />
              <View style={styles.buttonRow}>
                <Button mode="outlined" icon={({ size, color }) => <Copy size={size} color={color} />} contentStyle={styles.iconLabelContent} onPress={() => void handleCopy()} style={styles.secondaryButton}>
                  Copy message
                </Button>
                <Button mode="contained" buttonColor={d.red} onPress={() => void handleSave()} style={styles.secondaryButton}>
                  {editingDraftId ? 'Update draft' : 'Save draft'}
                </Button>
              </View>
              {saveError && <Text accessibilityRole="alert" style={styles.error}>{saveError}</Text>}
              {saveMessage && <Text accessibilityLiveRegion="polite" style={styles.success}>{saveMessage}</Text>}
              {generationMessage && <Text accessibilityLiveRegion="polite" style={c.summary}>{generationMessage}</Text>}
            </View>
            <Card style={styles.card}>
              <Card.Content style={styles.cardContent}>
                <Text variant="titleMedium" style={styles.sectionTitle}>Saved drafts</Text>
                {drafts.length === 0 ? (
                  <Text style={styles.empty}>No saved drafts yet.</Text>
                ) : (
                  drafts.map((draft) => (
                    <View key={draft.id} style={styles.draftItem}>
                      <Text style={styles.draftTitle}>{draft.subject}</Text>
                      <Text style={styles.draftMeta}>{new Date(draft.createdAt).toLocaleDateString()}</Text>
                      <Text numberOfLines={4} style={styles.draftBody}>{draft.body}</Text>
                      <Button mode="text" onPress={() => {
                        setEditingDraftId(draft.id); setSubject(draft.subject); setBody(draft.body);
                        setGenerationResult(null); setSaveMessage(''); setGenerationMessage(''); setSaveError('');
                        scroll.current?.scrollTo({ y: columnTop.current + editorTop.current, animated: false });
                       }}>
                        Edit draft
                      </Button>
                      <Button mode="text" onPress={() => void handleDelete(draft.id)}>
                        Delete draft
                      </Button>
                    </View>
                  ))
                )}
              </Card.Content>
            </Card>
          </View>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: c.page,
  innerWidth: c.wrap,
  content: { paddingBottom: 24 },
  columns: { gap: 16 },
  sideBySide: { flexDirection: 'row', alignItems: 'flex-start' },
  column: { gap: 14, minWidth: 0 },
  editor: { borderTopWidth: 3, borderTopColor: d.red },
  error: { color: colors.danger },
  subtitle: { ...c.summary, textAlign: 'center' },
  input: c.search,
  primaryButton: { borderRadius: 8 },
  buttonRow: c.actions,
  secondaryButton: { flexGrow: 1, borderRadius: 8 },
  iconLabelContent: { gap: 6 },
  card: c.panel,
  cardContent: c.content,
  sectionTitle: d.section,
  choiceButton: { alignItems: 'flex-start' },
  choiceButtonLabel: { textAlign: 'left', color: d.icon, fontSize: 14 },
  selectedOffice: { fontWeight: '700', color: d.navy },
  officeDetails: c.summary,
  officialSearch: c.search,
  success: { color: colors.success, fontSize: 15 },
  issueContextCard: c.panel,
  contextKicker: c.label,
  issueContextTitle: d.section,
  issueContextSummary: c.summary,
  changeIssueButton: { alignSelf: 'flex-start' },
  sectionLabel: { color: d.navy, fontSize: 14, fontWeight: '600' },
  toneRow: c.actions,
  toneChip: { paddingHorizontal: 12 },
  toneChipSelected: { borderColor: d.icon },
  toneText: { fontSize: 14 },
  toneTextSelected: { fontWeight: '700' },
  draftItem: { borderTopWidth: 1, borderColor: d.stroke, paddingTop: 12, gap: 6 },
  draftTitle: { color: d.navy, fontWeight: '700' },
  draftMeta: d.caption,
  draftBody: c.summary,
  empty: d.caption,
});
