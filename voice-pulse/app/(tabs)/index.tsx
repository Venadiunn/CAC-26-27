import { useInterests } from '../../lib/interest-context';
import { useAuth } from '../../lib/auth-context';
import { rankTopics, topicFor, type Topic } from '../../lib/interests';
import { useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text as Headline, useWindowDimensions, View } from 'react-native';
import { ArrowRight, Brain, Check, ChevronRight, Cpu, GraduationCap, Landmark, Leaf, MapPin, MessageCircle, Newspaper, PenLine, Search, Users, X } from 'lucide-react-native';
import { IssuePhoto } from '../../components/IssuePhoto';
import { Carousel } from '../../components/Carousel';
import { DashboardActivity } from '../../components/DashboardActivity';
import { Text, TextInput } from '../../components/ui';
import { liveAiEnabled } from '../../services/ai';
import { useIssueCatalog } from '../../services/issue-catalog';
import { ISSUE_CATEGORIES, searchIssues, type IssueRecord } from '../../services/issues';
import { colors, dashboard as d, radii, spacing } from '../../theme';

const categories = ['All', ...ISSUE_CATEGORIES];
const topics: Record<string, typeof Cpu> = {
  'Technology and AI': Cpu, Education: GraduationCap, Environment: Leaf, 'Mental Health': Brain,
};
const actions = [
  { label: liveAiEnabled ? 'Ask VOICE' : 'Civic Helper preview', icon: MessageCircle, path: liveAiEnabled ? '/companion' : '/helper' },
  { label: 'Find officials', icon: Users, path: '/officials' },
  { label: 'Draft a message', icon: PenLine, path: '/advocacy' },
  { label: 'Civic news', icon: Newspaper, path: '/news' },
] as const;

function QuickActions() {
  const router = useRouter();
  return <View style={[s.panel, s.actionsPanel]}>
    <Text style={d.section}>Quick actions</Text>
    {actions.map(({ label, icon: Icon, path }, i) =>
      <Pressable key={path} accessibilityRole="link" onPress={() => router.push(path)}
        style={({ pressed }) => [s.action, i > 0 && s.separator, pressed && s.pressed]}>
        <View style={s.quickIcon}>
          <Icon size={20} color={d.icon} />
        </View>
        <Text style={s.actionTitle}>{label}</Text>
        <ChevronRight size={17} color={colors.muted} />
      </Pressable>)}
  </View>;
}

function Featured({ issue }: { issue: IssueRecord }) {
  const router = useRouter();
  const { width, fontScale } = useWindowDimensions();
  const compact = width < 680 || fontScale > 1.25;
  const details = () => router.push({ pathname: '/issues/[id]', params: { id: issue.id } });
  const explain = () => router.push({ pathname: '/companion', params: { issueId: issue.id, question: issue.title, feature: 'explain' } });
  return <View style={!compact && s.spread}>
    <IssuePhoto key={issue.id} id={issue.id} compact={compact} />
    <View style={[s.copy, compact ? s.compactCopy : s.grow]}>
      <Text style={s.tag}>{issue.category}</Text>
      <Headline accessibilityRole="header" style={[s.heroTitle, compact && s.smallTitle]}>{issue.title}</Headline>
      <Text numberOfLines={3} style={s.summary}>{issue.summary}</Text>
      <View style={[s.buttons, compact && s.centerButtons]}>
        <Pressable accessibilityRole="link" onPress={liveAiEnabled ? explain : details}
          style={({ pressed }) => [s.cta, pressed && s.pressed]}>
          <Text style={s.ctaText}>{liveAiEnabled ? 'Understand issue' : 'Read issue overview'}</Text>
          <ArrowRight size={17} color={colors.surface} />
        </Pressable>
        {liveAiEnabled && <Pressable accessibilityRole="link" onPress={details} style={s.link}>
          <Text style={s.details}>Issue details</Text>
        </Pressable>}
      </View>
    </View>
  </View>;
}

function IssueRows({ items }: { items: IssueRecord[] }) {
  const router = useRouter();
  return <View style={s.list}>
    {items.map((issue, i) => {
      const Icon = topics[issue.category] ?? Landmark;
      return <Pressable key={issue.id} accessibilityRole="link"
        onPress={() => router.push({ pathname: '/issues/[id]', params: { id: issue.id } })}
        style={({ pressed }) => [s.listRow, i > 0 && s.separator, pressed && s.pressed]}>
        <View style={s.badge}><Icon size={20} color={d.icon} /></View>
        <View style={s.grow}>
          <Text style={d.caption}>{issue.category}</Text>
          <Text style={s.rowTitle}>{issue.title}</Text>
          <Text style={d.caption} numberOfLines={2}>{issue.summary}</Text>
        </View>
        <ChevronRight size={18} color={colors.muted} />
      </Pressable>;
    })}
  </View>;
}

export default function HomeScreen() {
  const router = useRouter();
  const { width, fontScale } = useWindowDimensions();
  const wide = width >= d.columnsAt && fontScale < 1.4;
  const compact = width < 680;
  const { records, loading } = useIssueCatalog();
  const { session } = useAuth();
  const owner = session?.user.id ?? 'guest';
  const prefs = useInterests();
  const [activity, setActivity] = useState<{ owner: string; saved: Topic[] }>();
  const onIssues = useCallback((issues: IssueRecord[]) => {
    const saved = issues.map(issue => topicFor(issue.category)).filter((id): id is Topic => !!id);
    setActivity({ owner, saved });
  }, [owner]);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState('All');
  const filtered = !!query.trim() || active !== 'All';
  const results = useMemo(() => searchIssues(query, { category: active === 'All' ? undefined : active }, records), [query, active, records]);
  // Show one issue per topic before repeating a category. Keep explicit search order intact.
  const spotlight = useMemo(() => {
    const seen = new Set<string>();
    const topics = results.filter(issue => {
      if (seen.has(issue.category)) return false;
      seen.add(issue.category);
      return true;
    });
    const civic = topics.find(issue => issue.category === 'Government and Civic Engagement');
    const editorial = civic ? [civic, ...topics.filter(issue => issue !== civic)] : topics;
    return rankTopics(editorial, item => [item.category], prefs.selected,
      activity?.owner === owner ? activity.saved : [], filtered).slice(0, 5);
  }, [results, prefs.selected, owner, activity, filtered]);
  const more = spotlight.flatMap(first =>
    results.filter(item => item.category === first.category && item.id !== first.id).slice(0, 1)
  ).slice(0, 3);
  const sidebar = <View style={[s.side, wide && s.rail]}><QuickActions />
    <View style={[s.panel, s.actionsPanel]}>
      <Text style={d.section}>{prefs.chosen ? 'Your interests' : 'Personalize your dashboard'}</Text>
      <Text style={d.caption}>{prefs.status === 'pending' ? 'Saved here. Account sync pending.' : prefs.chosen
        ? prefs.selected.length + (prefs.selected.length === 1 ? ' topic selected.' : ' topics selected.') + ' Saved issues also help order your dashboard.'
        : 'Choose which topics appear first. This step is optional.'}</Text>
      <Pressable accessibilityRole="link" onPress={() => router.push('/interests')} style={s.link}>
        <Text style={s.linkText}>{prefs.chosen ? 'Edit interests' : 'Choose interests'}</Text><ArrowRight size={16} color={d.icon} />
      </Pressable>
    </View>
    <DashboardActivity onIssues={onIssues} /></View>;
  return <ScrollView style={s.page} keyboardShouldPersistTaps="handled" contentContainerStyle={s.body}>
    <View style={[s.wrap, compact && s.compact]}>
      <View style={[s.top, !compact && s.inline]}>
        <View style={[s.heading, compact && s.centered]}>
          <View style={s.location}><MapPin size={15} color={d.red} />
            <Text style={s.locationText}>MISSOURI</Text></View>
          <Text accessibilityRole="header" style={[d.heading, compact && s.mobileHeading]}>Your civic dashboard</Text>
        </View>
        <TextInput accessibilityLabel="Search civic issue topics" placeholder="Search issue topics" value={query}
          onChangeText={setQuery} style={[s.search, !compact && s.searchWide]}
          left={<TextInput.Icon icon={() => <Search size={20} color={colors.textSoft} />} />}
          right={query ? <TextInput.Icon accessibilityLabel="Clear search" icon={() => <X size={17} color={d.icon} />} onPress={() => setQuery('')} /> : null} />
      </View>
      <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false}
        style={s.filters} contentContainerStyle={s.filterRow}>
        {categories.map(category => <Pressable key={category} accessibilityRole="button" accessibilityLabel={category}
          aria-pressed={category === active} accessibilityState={{ selected: category === active }}
          style={s.chipTarget} onPress={() => setActive(category)}>
          <View style={[s.chip, category === active && s.selected]}>
            {active === category && <Check size={15} color={colors.onPrimary} />}
            <Text style={[s.chipText, category === active && s.white]}>{category}</Text>
          </View>
        </Pressable>)}
      </ScrollView>
      <View style={[s.columns, wide && s.inline]}>
        <View style={wide && s.grow}>
          <View style={s.section}>
            <Text accessibilityRole="header" style={[d.section, s.flexTitle]} accessibilityLiveRegion="polite">
              {filtered ? `${results.length} ${results.length === 1 ? 'result' : 'results'}` : 'Issue spotlight'}
            </Text>
            <Pressable accessibilityRole="link" style={s.link} onPress={() => router.push('/issues')}>
              <Text style={s.linkText}>All issues</Text><ArrowRight size={16} color={d.icon} />
            </Pressable>
          </View>
          {!results.length ? <View style={s.panel}>
            <Text accessibilityLiveRegion="polite" style={s.rowTitle}>{loading ? 'Loading issues…' : 'No matching issues'}</Text>
            {filtered && <Pressable accessibilityRole="button" style={s.link} onPress={() => { setActive('All'); setQuery(''); }}>
              <Text style={s.linkText}>Clear search and filters</Text>
            </Pressable>}
          </View> : filtered ? <IssueRows items={results} /> :
            <View style={s.feature}>
              <Carousel key={JSON.stringify([owner, prefs.selected])} label="featured issue" items={spotlight} title={item => item.title}
                renderItem={item => <Featured issue={item} />} />
            </View>}
          {!wide && !filtered && <View style={s.mobileSide}>{sidebar}</View>}
          {!filtered && more.length > 0 && <>
            <Text accessibilityRole="header" style={[d.section, s.more]}>More to explore</Text>
            <IssueRows items={more} />
          </>}
        </View>
        {(wide || filtered) && sidebar}
      </View>
    </View>
  </ScrollView>;
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: d.paper },
  body: { alignItems: 'center' },
  wrap: { width: '100%', maxWidth: d.maxWidth, padding: d.gutter, paddingBottom: 56 },
  compact: { padding: 16, paddingBottom: 36 },
  top: { gap: 14, justifyContent: 'space-between' },
  heading: { flexShrink: 1, gap: 3 },
  centered: { alignItems: 'center' },
  mobileHeading: { textAlign: 'center', fontSize: 24, lineHeight: 30 },
  location: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  locationText: { fontSize: 11, letterSpacing: 1.6, color: d.red, fontWeight: '700' },
  search: { backgroundColor: colors.surface, borderRadius: d.radius },
  searchWide: { width: '40%', maxWidth: 400, alignSelf: 'center' },
  filters: { marginTop: 12, flexGrow: 0 },
  filterRow: { flexGrow: 1, justifyContent: 'center', gap: 8, paddingHorizontal: 2 },
  chipTarget: { minHeight: 48, justifyContent: 'center' },
  chip: { minHeight: 36, flexDirection: 'row', gap: 5, alignItems: 'center', backgroundColor: colors.surface,
    borderRadius: radii.pill, paddingHorizontal: 14, borderWidth: 1, borderColor: colors.border },
  chipText: { fontSize: 13, fontWeight: '600', color: colors.primary },
  selected: { backgroundColor: d.icon, borderColor: d.icon },
  white: { color: colors.onPrimary },
  columns: { gap: d.gutter, marginTop: 8 },
  inline: { flexDirection: 'row', alignItems: 'flex-start' },
  grow: { flex: 1, minWidth: 0 },
  side: { gap: spacing.md },
  rail: { width: '30%', marginTop: 48 },
  mobileSide: { marginTop: spacing.md },
  panel: { backgroundColor: colors.surface, padding: spacing.lg, borderRadius: d.radius, gap: 6, borderWidth: 1, borderColor: d.stroke },
  action: { flexDirection: 'row', minHeight: 54, gap: 8, alignItems: 'center' },
  actionTitle: { flex: 1, fontSize: 15, fontWeight: '600', color: colors.primaryStrong },
  badge: { width: 38, height: 38, borderRadius: 8, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  actionsPanel: { borderTopWidth: 4, borderTopColor: d.icon, gap: 0, paddingBottom: 8 },
  quickIcon: { width: 28, alignItems: 'center' },
  pressed: { opacity: 0.76 },
  section: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, alignItems: 'center' },
  flexTitle: { flexShrink: 1 },
  link: { alignItems: 'center', flexDirection: 'row', minHeight: 48, gap: 5 },
  linkText: { color: d.icon, fontWeight: '700', fontSize: 14 },
  feature: { borderRadius: d.radius, overflow: 'hidden', backgroundColor: colors.surface, borderWidth: 1, borderColor: d.stroke },
  spread: { flexDirection: 'row-reverse', minHeight: 294 },
  copy: { padding: 26, justifyContent: 'center' },
  compactCopy: { padding: 16 },
  tag: { color: d.red, fontWeight: '700', fontSize: 12, lineHeight: 17, textTransform: 'uppercase', letterSpacing: 1 },
  heroTitle: { fontFamily: Platform.OS === 'web' ? 'Georgia, "Times New Roman", serif' : 'serif',
    fontSize: 36, lineHeight: 39, letterSpacing: -0.6, fontWeight: '700', color: d.navy, marginTop: 10 },
  smallTitle: { fontSize: 28, lineHeight: 31, marginTop: 6 },
  summary: { color: '#394B62', fontSize: 15, lineHeight: 22, marginTop: 9 },
  centerButtons: { justifyContent: 'center' },
  buttons: { marginTop: 16, gap: 12, flexDirection: 'row', flexWrap: 'wrap' },
  cta: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 17, backgroundColor: d.red, borderRadius: 7, maxWidth: '100%' },
  ctaText: { fontSize: 14, fontWeight: '700', color: colors.surface, flexShrink: 1 },
  details: { fontSize: 14, fontWeight: '700', color: d.icon },
  more: { marginTop: 22, marginBottom: 12 },
  list: { backgroundColor: colors.surface, borderRadius: d.radius, borderWidth: 1, borderColor: d.stroke, paddingHorizontal: 16 },
  listRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center', paddingVertical: 15 },
  separator: { borderTopWidth: 1, borderColor: d.stroke },
  rowTitle: { color: colors.primaryStrong, fontSize: 16, fontWeight: '700', marginVertical: 2 },
});
