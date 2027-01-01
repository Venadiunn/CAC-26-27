import { useCallback, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { Bookmark, ChevronRight, FileText, Newspaper } from 'lucide-react-native';
import { getSavedArticles, getSavedDrafts, getSavedIssues } from '../lib/storage';
import { useAuth } from '../lib/auth-context';
import type { IssueRecord } from '../services/issues';
import type { Article } from '../types';
import { colors, dashboard, spacing } from '../theme';
import { Text } from './ui';

type Activity = {
  issues: IssueRecord[];
  articles: Article[];
  drafts: { id: string; subject: string }[];
  partial: boolean;
};

async function readActivity(): Promise<Activity> {
  const [issues, articles, drafts] = await Promise.allSettled([
    getSavedIssues<IssueRecord>(), getSavedArticles<Article>(), getSavedDrafts<Activity['drafts'][number]>(),
  ]);
  return {
    issues: issues.status === 'fulfilled' ? issues.value : [],
    articles: articles.status === 'fulfilled' ? articles.value : [],
    drafts: drafts.status === 'fulfilled' ? drafts.value : [],
    partial: [issues, articles, drafts].some(result => result.status === 'rejected'),
  };
}

type ActivityProps = { onIssues: (issues: IssueRecord[]) => void };

export function DashboardActivity({ onIssues }: ActivityProps) {
  const { session, syncing, loading } = useAuth();
  const [revision, retry] = useState(0);
  return <View style={styles.panel}>
    <Text style={dashboard.section}>Your saved work</Text>
    {loading || syncing ? <Loading /> : <SavedActivity onIssues={onIssues} key={(session?.user.id ?? 'guest') + revision} retry={() => retry(n => n + 1)} />}
  </View>;
}

function Loading() {
  return <Text accessibilityLiveRegion="polite" style={dashboard.caption}>Loading saved work…</Text>;
}

function SavedActivity({ retry, onIssues }: ActivityProps & { retry: () => void }) {
  const router = useRouter();
  const [data, setData] = useState<Activity>();
  useFocusEffect(useCallback(() => {
    let active = true;
    void readActivity().then(result => { if (active) { setData(result); onIssues(result.issues); } });
    return () => { active = false; };
  }, [onIssues]));
  if (!data) return <Loading />;
  const saved = () => router.push('/dashboard');
  const rows = [
    { label: 'Saved issue', icon: Bookmark, item: data.issues[0]?.title, count: data.issues.length },
    { label: 'Article on this device', icon: Newspaper, item: data.articles[0]?.title, count: data.articles.length },
    { label: 'Draft', icon: FileText, item: data.drafts[0] && (data.drafts[0].subject || 'Untitled draft'), count: data.drafts.length },
  ].filter(row => row.count);
  return <>
    {!data.partial && !rows.length && <View style={styles.empty}>
      <Bookmark size={22} color={dashboard.icon} />
      <Text style={[dashboard.caption, styles.copy]}>Save an issue or article, or start a draft to find it here.</Text>
    </View>}
    {rows.map(({ label, icon: Icon, item, count }) =>
      <Pressable key={label} accessibilityRole="link" onPress={saved} style={styles.row}>
        <Icon size={18} color={dashboard.icon} />
        <View style={styles.copy}>
          <Text style={dashboard.caption}>{label} · {count}</Text>
          <Text numberOfLines={2} style={styles.title}>{item}</Text>
        </View>
        <ChevronRight size={16} color={colors.muted} />
      </Pressable>)}
    {data.partial && <Pressable accessibilityRole="button" style={styles.row} onPress={retry}>
      <Text style={dashboard.caption}>Some saves couldn’t load. Tap to retry.</Text>
    </Pressable>}
    <Pressable accessibilityRole="link" onPress={saved} style={styles.row}>
      <Text style={styles.title}>View saved work</Text><ChevronRight size={16} color={dashboard.icon} />
    </Pressable>
  </>;
}

const styles = StyleSheet.create({
  panel: { padding: spacing.lg, paddingBottom: spacing.xs, borderRadius: dashboard.radius, backgroundColor: colors.surface, gap: spacing.xs, borderWidth: 1, borderColor: dashboard.stroke, borderTopWidth: 4, borderTopColor: dashboard.red },
  row: { flexDirection: 'row', gap: spacing.xs, alignItems: 'center', minHeight: 48 },
  empty: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingTop: 6 },
  copy: { flex: 1, minWidth: 0 },
  title: { fontSize: 14, fontWeight: '600', color: colors.primary },
});
