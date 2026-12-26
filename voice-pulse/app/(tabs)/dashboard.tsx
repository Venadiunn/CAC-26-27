import { useCallback, useState, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Bookmark, ChevronRight, FileText, Newspaper, UserRound } from 'lucide-react-native';
import { Path, Rect, Svg } from 'react-native-svg';
import { Button, Text } from '../../components/ui';
import { c, Headline } from '../../components/CivicLayout';
import { useAuth } from '../../lib/auth-context';
import { isSupabaseConfigured } from '../../lib/supabase';
import { getSavedArticles, getSavedDrafts, getSavedIssues, removeSavedIssue } from '../../lib/storage';
import { useIssueCatalog } from '../../services/issue-catalog';
import type { IssueRecord } from '../../services/issues';
import { colors, dashboard as d } from '../../theme';
import type { Article } from '../../types';

type Draft = { id: string; subject: string; body: string; createdAt?: string; updatedAt?: string; issueId?: string };
type Library = { issues: IssueRecord[] | null; articles: Article[] | null; drafts: Draft[] | null };

function LibraryMark() {
  return <View accessible={false} aria-hidden>
    <Svg width={112} height={78} viewBox="0 0 112 78" fill="none">
      <Path d="M8 69H104M20 74H92" stroke="#B8CDE3" strokeWidth={2} strokeLinecap="round" />
      <Rect x={20} y={14} width={64} height={49} rx={4} transform="rotate(-9 52 38)" fill="#DBE9F8" stroke={d.icon} strokeWidth={2} />
      <Rect x={28} y={15} width={64} height={54} rx={4} fill="white" stroke={d.navy} strokeWidth={2.5} />
      <Path d="M38 29H59M38 36H53M38 47H81M38 54H75" stroke={d.icon} strokeWidth={3} strokeLinecap="round" />
      <Path d="M67 10H83V40L75 34L67 40Z" fill={d.red} />
      <Path d="M75 14L76.5 18H81L77.4 20.6L78.8 25L75 22.3L71.2 25L72.6 20.6L69 18H73.5Z" fill="white" />
    </Svg>
  </View>;
}

function LibraryLink({ title, detail, onPress, icon: Icon, action }: {
  title: string; detail?: string; onPress: () => void; icon?: typeof Bookmark; action?: string;
}) {
  return <Pressable accessibilityRole="link" accessibilityLabel={action ? action + ': ' + title : undefined}
    onPress={onPress} style={({ pressed }) => [s.row, pressed && s.pressed]}>
    {Icon && <View style={s.icon}><Icon color={d.icon} size={21} /></View>}
    <View style={s.copy}>
      <Text style={s.title}>{title}</Text>
      {!!detail && <Text numberOfLines={2} style={s.detail}>{detail}</Text>}
    </View>
    <ChevronRight size={18} color={d.icon} />
  </Pressable>;
}

function Collection({ name, count, children, link, onPress, icon: Icon }: {
  name: string; count?: number; children: ReactNode; link: string; onPress: () => void; icon: typeof Bookmark;
}) {
  return <View style={s.section}>
    <View style={s.sectionHead}>
      <Icon color={d.navy} size={20} />
      <Text accessibilityRole="header" style={s.heading}>{name}</Text>
      {count !== undefined && <Text style={s.count}>{count}</Text>}
    </View>
    {count === undefined ? <Text style={s.detail}>Couldn’t load this section.</Text> : children}
    <Pressable accessibilityRole="link" onPress={onPress} style={s.action}>
      <Text style={s.actionText}>{link}</Text><ChevronRight size={16} color={d.icon} />
    </Pressable>
  </View>;
}

export default function DashboardScreen() {
  const { session } = useAuth();
  return <SavedLibrary key={session?.user.id ?? 'guest'} />;
}

function SavedLibrary() {
  const router = useRouter();
  const { session, loading: authLoading, syncing, syncError, retryLocalSync } = useAuth();
  const [library, setLibrary] = useState<Library>();
  const [revision, retry] = useState(0);
  const [error, setError] = useState('');
  const catalog = useIssueCatalog();
  const catalogById = new Map(catalog.records.map(issue => [issue.id, issue]));

  const remove = async (id: string) => {
    try {
      await removeSavedIssue<IssueRecord>(issue => issue.id === id);
      setLibrary(current => current && { ...current, issues: current.issues?.filter(item => item.id !== id) ?? null });
    } catch {
      setError('Could not remove this saved issue. Try again.');
    }
  };

  useFocusEffect(useCallback(() => {
    if (authLoading || syncing) return;
    let active = true;
    setError('');
    void Promise.allSettled([getSavedIssues<IssueRecord>(), getSavedArticles<Article>(), getSavedDrafts<Draft>()])
      .then(([issues, articles, drafts]) => {
        if (!active) return;
        setLibrary({
          issues: issues.status === 'fulfilled' ? issues.value : null,
          articles: articles.status === 'fulfilled' ? articles.value : null,
          drafts: drafts.status === 'fulfilled' ? drafts.value : null,
        });
      });
    return () => { active = false; };
    // Retry must restart the focused request even if the account is unchanged.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, syncing, revision]));

  const issues = () => router.push('/issues');
  const news = () => router.push('/news');
  const compose = () => router.push('/advocacy');
  const partial = library && Object.values(library).some(items => items === null);
  const empty = library && !partial && !library.issues?.length && !library.articles?.length && !library.drafts?.length;
  return <ScrollView style={c.page} contentContainerStyle={s.page}>
    <View style={s.wrap}>
      <Text accessibilityRole="header" style={[d.heading, c.center]}>Saved</Text>
      {!!syncError && <View style={s.status}>
        <Text accessibilityRole="alert" style={s.warning}>Some saves are still on this device. {syncError}</Text>
        <Button disabled={syncing} onPress={() => void retryLocalSync().catch(() => undefined)}>Retry sync</Button>
      </View>}
      {!!error && <Text accessibilityRole="alert" style={s.warning}>{error}</Text>}
      {partial && <View style={s.status}>
        <Text accessibilityRole="alert" style={s.warning}>Some saved items could not load.</Text>
        <Button onPress={() => retry(n => n + 1)}>Try again</Button>
      </View>}
      {!library ? <Text accessibilityLiveRegion="polite" style={[s.detail, c.center]}>Loading saved items…</Text> :
        empty ? <View style={[c.panel, s.surface]}>
          <View style={s.intro}>
            <LibraryMark />
            <Headline compact centered>Nothing saved yet</Headline>
            <Text style={s.introText}>Save an issue or article, or start a draft to pick up where you left off.</Text>
          </View>
          <LibraryLink title="Browse issues" icon={Bookmark} onPress={issues} />
          <LibraryLink title="Browse civic news" icon={Newspaper} onPress={news} />
          <LibraryLink title="Start a draft" icon={FileText} onPress={compose} />
        </View> : <View style={[c.panel, s.surface]}>
          <Collection name="Saved issues" icon={Bookmark} count={library.issues?.length} link="Browse issues" onPress={issues}>
            {library.issues?.map(item => {
              const current = catalogById.get(item.id);
              if (!current && (item.catalogMissing || catalog.source !== 'bundled')) {
                return <View key={item.id} style={s.unavailable}>
                  <Text style={s.title}>{item.title}</Text>
                  <Button onPress={() => void remove(item.id)}>Remove saved record</Button>
                </View>;
              }
              return <LibraryLink key={item.id} title={current?.title ?? item.title} detail={current?.category ?? item.category}
                onPress={() => router.push({ pathname: '/issues/[id]', params: { id: item.id } })} />;
            })}
          </Collection>
          <Collection name="Saved articles" icon={Newspaper} count={library.articles?.length} link="Browse civic news" onPress={news}>
            {library.articles?.map(article => <LibraryLink key={article.id} title={article.title} detail={article.sourceName}
              onPress={() => router.push({ pathname: '/story/[id]', params: { id: article.id } })} />)}
          </Collection>
          <Collection name="Drafts" icon={FileText} count={library.drafts?.length} link={library.drafts?.length ? 'Manage drafts' : 'Start a draft'} onPress={compose}>
            {library.drafts?.map(draft => {
              const date = new Date(draft.createdAt ?? draft.updatedAt ?? '');
              const preview = Platform.OS === 'android' ? draft.body.replace(/\s+/g, ' ').trim() : draft.body;
              const detail = [Number.isFinite(date.getTime()) && date.toLocaleDateString(), preview].filter(Boolean).join(' · ');
              return <LibraryLink key={draft.id} title={draft.subject || 'Untitled draft'} detail={detail} action="Edit draft"
                onPress={() => router.push({ pathname: '/advocacy', params: { draftId: draft.id, ...(draft.issueId && { issueId: draft.issueId }) } })} />;
            })}
          </Collection>
        </View>}
      <View style={s.account}>
        <UserRound size={18} color={colors.muted} />
        <Text style={[s.detail, c.grow]}>{session ? 'Issues and drafts sync with your account. Articles stay on this device.' :
          'Saved on this device. Sign in to sync issues and drafts.'}</Text>
        {isSupabaseConfigured && <Button mode="outlined" onPress={() => router.push({ pathname: '/auth', params: { next: '/dashboard' } })}>
          {session ? 'Account' : 'Sign in'}
        </Button>}
      </View>
    </View>
  </ScrollView>;
}

const s = StyleSheet.create({
  page: { alignItems: 'center', padding: 16, paddingTop: 24, paddingBottom: 40 },
  wrap: { width: '100%', maxWidth: 680, gap: 16 },
  surface: { paddingHorizontal: 18, borderTopColor: d.icon, borderTopWidth: 3, overflow: 'hidden' },
  intro: { alignItems: 'center', paddingTop: 28, paddingBottom: 24, gap: 12 },
  introText: { ...c.summary, maxWidth: 360, textAlign: 'center' },
  section: { paddingTop: 18, paddingBottom: 4 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingBottom: 12 },
  heading: { ...d.section, flex: 1 },
  count: { ...d.caption, color: d.icon, fontWeight: '700', paddingHorizontal: 9, paddingVertical: 3, borderRadius: 6, backgroundColor: '#EDF4FF' },
  row: { minHeight: 66, paddingVertical: 13, flexDirection: 'row', gap: 12, alignItems: 'center', borderTopWidth: 1, borderColor: d.stroke },
  copy: { flex: 1, minWidth: 0, gap: 3 },
  title: { color: d.navy, fontWeight: '600', fontSize: 16, lineHeight: 22 },
  detail: { color: colors.textSoft, fontSize: 14, lineHeight: 20 },
  icon: { width: 36, height: 36, borderRadius: 9, backgroundColor: '#EDF4FF', alignItems: 'center', justifyContent: 'center' },
  pressed: { backgroundColor: colors.surfaceAlt },
  action: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, borderColor: d.stroke },
  actionText: { fontSize: 14, fontWeight: '600', color: d.icon, flexShrink: 1 },
  account: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 4 },
  status: { gap: 4, alignItems: 'center' },
  warning: { color: colors.danger, fontSize: 14, lineHeight: 20 },
  unavailable: { paddingVertical: 8, gap: 4 },
});
