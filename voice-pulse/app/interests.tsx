import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Check } from 'lucide-react-native';
import { accountDestination } from '../lib/auth-flow';
import { useRouter, useLocalSearchParams, type Href } from 'expo-router';
import BackButton from '../components/BackButton';
import { CivicTitle, c } from '../components/CivicLayout';
import { Button, Text } from '../components/ui';
import { useAuth } from '../lib/auth-context';
import { useInterests } from '../lib/interest-context';
import { topicIds, topics, type Topic } from '../lib/interests';
import { dashboard as d } from '../theme';

export default function Interests() {
  const { session, loading } = useAuth();
  return <ScrollView style={c.page}>
    <View style={[c.reader, styles.wrap]}>
      <BackButton />
      <CivicTitle label="Dashboard" title="Your interests" />
      {!loading && <Editor key={session?.user.id ?? 'guest'} account={!!session} />}
    </View>
  </ScrollView>;
}

function Editor({ account }: { account: boolean }) {
  const router = useRouter();
  const { next } = useLocalSearchParams<{ next?: string }>();
  const prefs = useInterests();
  const [draft, setDraft] = useState<Topic[]>();
  const selected = draft ?? prefs.selected;
  const busy = !prefs.ready || prefs.status === 'saving' || prefs.status === 'loading';
  const extras = prefs.guest.filter(id => !selected.includes(id));
  const save = async () => {
    await prefs.save(selected);
    if (prefs.snapshot().status !== 'storage-error') setDraft(undefined);
  };
  const notice = {
    loading: 'Loading interests…',
    saving: 'Saving interests…',
    offline: 'Couldn’t reach your account. Changes made here will sync when you reconnect.',
    pending: 'Saved on this device. Your account update is waiting for a connection.',
    'storage-error': 'Device storage is unavailable. Try saving again.',
    saved: account ? 'Your interests sync with your account.' : 'Guest interests stay on this device.',
  };
  return <>
    <Text style={[c.summary, c.center]}>Choose topics to see first. Saved issues also help order your dashboard. You can still browse and search every topic.</Text>
    <View style={[c.panel, c.rule, c.content]}>
      <Text accessibilityRole="header" style={d.section}>Topics · {selected.length} of {topicIds.length}</Text>
      {topicIds.map(id => {
        const checked = selected.includes(id);
        return <Pressable key={id} accessibilityRole="checkbox" accessibilityLabel={topics[id]}
          aria-checked={checked} accessibilityState={{ checked, disabled: busy }} disabled={busy}
          onPress={() => setDraft(checked ? selected.filter(item => item !== id) : [...selected, id])}
          style={[styles.topic, checked && styles.selected]}>
          <View style={[styles.box, checked && styles.filled]}>{checked && <Check size={17} color="white" />}</View>
          <Text style={[c.summary, c.grow]}>{topics[id]}</Text>
        </Pressable>;
      })}
      <View style={[c.actions, c.centeredRow]}>
        <Button mode="contained" disabled={busy} onPress={() => void save()}>Save interests</Button>
        <Button disabled={busy || !selected.length} onPress={() => setDraft([])}>Clear choices</Button>
      </View>
      <Text accessibilityLiveRegion="polite" style={[d.caption, c.center]}>{draft && prefs.status === 'saved' ? 'Unsaved changes' : notice[prefs.status]}</Text>
      {['pending','offline','storage-error'].includes(prefs.status) && <Button onPress={() => void prefs.refresh()}>Retry sync</Button>}
    </View>
    {account && extras.length > 0 && <View style={[c.panel, c.content]}>
      <Text style={d.section}>Guest interests on this device</Text>
      <Text style={c.summary}>{extras.map(id => topics[id]).join(' · ')}</Text>
      <Text style={d.caption}>Your account keeps its own choices. Add guest topics to your selection, then save to confirm.</Text>
      <Button mode="outlined" disabled={busy} onPress={() => setDraft([...selected, ...extras])}>Add guest interests</Button>
    </View>}
    <Button onPress={() => next ? router.dismissTo(accountDestination(next) as Href) : router.navigate('/')}>{prefs.chosen ? (next ? 'Continue' : 'View dashboard') : 'Skip for now'}</Button>
  </>;
}

const styles = StyleSheet.create({
  wrap: { maxWidth: 620, paddingBottom: 32 },
  topic: { flexDirection: 'row', alignItems: 'center', minHeight: 50, padding: 12, gap: 12, borderWidth: 1,
    borderRadius: 8, borderColor: d.stroke },
  selected: { borderColor: d.icon, backgroundColor: '#EDF4FF' },
  box: { width: 21, height: 21, borderWidth: 1, borderRadius: 5, borderColor: d.icon, alignItems: 'center', justifyContent: 'center' },
  filled: { backgroundColor: d.icon },
});
