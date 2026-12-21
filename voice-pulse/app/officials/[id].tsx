import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, ScrollView, StyleSheet, View } from 'react-native';
import { Button, Card, Text } from '../../components/ui';
import BackButton from '../../components/BackButton';
import { getOfficialById } from '../../services/officials';
import { officeContext } from '../../services/official-directory';
import { dashboard as d } from '../../theme';
import { c, Headline } from '../../components/CivicLayout';
import type { Official } from '../../types';

export default function OfficialDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [official, setOfficial] = useState<Official>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [linkError, setLinkError] = useState('');

  useEffect(() => {
    let active = true;
    // Clear state for the new asynchronous load so stale records are not shown as current.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    setOfficial(undefined);
    setError('');
    void getOfficialById(id).then((record) => {
      if (active) setOfficial(record);
    }).catch(() => {
      if (active) setError('The officials directory is unavailable. Try again later.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [id]);

  const open = (url: string) => {
    setLinkError('');
    void Linking.openURL(url).catch(() => setLinkError('Could not open this link.'));
  };
  const office = official ? officeContext(official) : undefined;

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content}>
      <View style={styles.inner}>
        <BackButton />
        {loading ? <Text accessibilityLiveRegion="polite">Loading office details…</Text> : null}
        {error ? <Text accessibilityRole="alert">{error}</Text> : null}
        {!loading && !error && !official ? <Text>This official is unavailable in the directory.</Text> : null}
        {official && office ? <>
          <Text style={c.label}>{official.jurisdiction}</Text>
          <Headline>{official.fullName}</Headline>
          <Button mode="contained" buttonColor={d.red} onPress={() => router.push({ pathname: '/advocacy', params: { officialId: official.id } })}>
            Draft a message
          </Button>
          <Card style={[styles.card, c.rule]}><Card.Content style={styles.section}>
            <Text variant="titleLarge">The office</Text>
            <Text variant="titleMedium">{office.name}</Text>
            <Text style={styles.body}>{office.responsibilities}</Text>
            {office.sourceUrl ? <Button onPress={() => open(office.sourceUrl)}>Office responsibilities source</Button> : null}
          </Card.Content></Card>
          <Card style={styles.card}><Card.Content style={styles.section}>
            <Text variant="titleLarge">Listed officeholder</Text>
            <Text variant="titleMedium">{official.fullName}</Text>
            <Text>{official.officeTitle}</Text>
            <Text style={styles.body}>{official.lastVerifiedOn
              ? `Directory source checked ${official.lastVerifiedOn}. Confirm current details on the official website.`
              : 'This directory entry has no recorded verification date. Confirm the current officeholder and contact details on the official website.'}</Text>
            {official.sourceUrl ? <Button onPress={() => open(official.sourceUrl)}>Check official directory</Button> : null}
            {official.phone ? <Button onPress={() => open(`tel:${official.phone}`)}>Call {official.phone}</Button> : null}
            {official.email ? <Button onPress={() => open(`mailto:${official.email}`)}>Email office</Button> : null}
          </Card.Content></Card>
        </> : null}
        {linkError ? <Text accessibilityRole="alert">{linkError}</Text> : null}
        <Button onPress={() => router.replace('/officials')}>Browse officials</Button>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: c.page,
  content: { paddingBottom: 40 },
  inner: c.reader,
  card: c.panel,
  section: c.content,
  body: c.summary,
});
