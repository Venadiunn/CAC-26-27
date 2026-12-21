import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { ExternalLink } from 'lucide-react-native';
import { Button, Text } from './ui';
import { reportAiResponse, type ReportReason } from '../services/ai';
import { colors, dashboard, spacing } from '../theme';
import type { AiResponseDetails as Details } from '../types';

export default function AiResponseDetails({ result }: { result: Details }) {
  const [reportOpen, setReportOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [reported, setReported] = useState(false);

  const report = async (reason: ReportReason) => {
    if (!result.requestId) return;
    setSaving(true);
    setMessage('');
    try {
      await reportAiResponse(reason, result.requestId);
      setReported(true);
      setReportOpen(false);
      setMessage('Report received.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not submit the report.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.details}>
      {result.grounding === 'model_knowledge' ? <Text style={styles.note}>General conversation · not verified against sources</Text> : null}
      {result.mock ? <Text style={styles.note}>Sample response for preview testing</Text> : null}
      {result.grounding === 'insufficient' ? <Text style={styles.note}>More source evidence is needed.</Text> : null}
      {!!result.citations?.length && <Text accessibilityRole="header" style={styles.sources}>Sources ({result.citations.length})</Text>}
      {result.citations?.map((source, index) => (
        <Button
          key={source.id ?? source.url}
          mode="text"
          icon={() => <ExternalLink size={16} color={dashboard.icon} />}
          labelStyle={styles.citation}
          compact
          onPress={() => { void Linking.openURL(source.url).catch(() => setMessage('Could not open the source link.')); }}
        >
          {index + 1}. {source.title}
        </Button>
      ))}
      {result.requestId && !reported ? (
        <>
          <Button mode="text" compact onPress={() => setReportOpen(!reportOpen)}>
            {reportOpen ? 'Cancel report' : 'Report response'}
          </Button>
          {reportOpen ? (
            <View style={styles.reasons}>
              <Button disabled={saving} onPress={() => void report('incorrect')}>Incorrect</Button>
              <Button disabled={saving} onPress={() => void report('unsafe')}>Unsafe</Button>
              <Button disabled={saving} onPress={() => void report('other')}>Other</Button>
            </View>
          ) : null}
        </>
      ) : null}
      {message ? <Text accessibilityLiveRegion="polite" style={styles.note}>{message}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  details: { marginTop: spacing.md, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: colors.border, alignSelf: 'stretch', alignItems: 'flex-start', gap: spacing.sm },
  note: dashboard.caption,
  sources: { ...dashboard.section, fontSize: 16 },
  citation: { color: dashboard.icon, textAlign: 'left', fontSize: 15 },
  reasons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
