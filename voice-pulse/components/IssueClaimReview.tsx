import { useEffect, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { Button, Card, Checkbox, Text, TextInput } from 'react-native-paper';
import { requestApi } from '../services/client-api';
import { colors, spacing } from '../theme';
import type { IssueClaimDraft, IssueClaimProposal, IssueGuide, IssueSourceChange } from '../types';
import { formatNewsDate } from '../services/news';
import { ReviewIssuePicker, type ReviewAction } from './NewsReviewCard';

const route = '/api/review/issues';
const sourceRoute = '/api/review/issue-sources';
const empty = { statement: '', sourceUrl: '', sourceLocation: '', closesOn: '', participation: false };
type IssueReviewDetail = { guide: IssueGuide; baseHash: string; suggestedDraft?: IssueClaimDraft };
type SourceReview = {
  changes: IssueSourceChange[];
  watches: { registered: number; enabled: number; manual: number };
  manual: { id: string; sourceUrl: string; issueTitle: string; checkedAt: string }[];
};

export default function IssueClaimReview({ refresh, busy, run }: { refresh: number; busy: boolean; run: ReviewAction }) {
  const [issueId, setIssueId] = useState('');
  const [current, setCurrent] = useState<IssueReviewDetail | null>(null);
  const [proposals, setProposals] = useState<IssueClaimProposal[]>([]);
  const [sources, setSources] = useState<SourceReview | null>(null);
  const [loadError, setLoadError] = useState('');
  const [claimId, setClaimId] = useState('');
  const [editingBase, setEditingBase] = useState('');
  const [draft, setDraft] = useState(empty);
  const [remove, setRemove] = useState(false);

  useEffect(() => {
    let active = true;
    void Promise.all([
      requestApi<{ proposals: IssueClaimProposal[] }>(route),
      issueId ? requestApi<IssueReviewDetail>(route + '?issueId=' + encodeURIComponent(issueId)) : null,
    ]).then(([queue, issue]) => {
      if (!active) return;
      setProposals(queue.proposals);
      setCurrent(issue);
      setLoadError('');
    }).catch((error: unknown) => {
      if (active) setLoadError(error instanceof Error ? error.message : 'Issue review is unavailable.');
    });
    return () => { active = false; };
  }, [issueId, refresh]);

  useEffect(() => {
    let active = true;
    void requestApi<SourceReview>(sourceRoute)
      .then((result) => { if (active) setSources(result); })
      .catch(() => { if (active) setSources(null); });
    return () => { active = false; };
  }, [refresh]);

  const reset = () => { setClaimId(''); setEditingBase(''); setDraft(empty); setRemove(false); };
  const edit = (change: Partial<typeof empty>) => setDraft((previous) => ({ ...previous, ...change }));
  const suggestedDraft = current?.suggestedDraft;
  const selectIssue = (id: string) => {
    if (id === issueId) return;
    setCurrent(null);
    setIssueId(id);
    reset();
  };

  return (
    <View style={styles.fields}>
      <Card style={styles.card}>
        <Card.Content style={styles.fields}>
          <Text variant="titleLarge">Issue claim review</Text>
          {loadError ? <Text accessibilityRole="alert">{loadError}</Text> : null}
          <ReviewIssuePicker selected={issueId ? [issueId] : []} limit={1} onChange={([id = '']) => selectIssue(id)} />
          {current ? (
            <>
              <Text>{current.guide.title}</Text>
              <Button mode={claimId ? 'text' : 'contained-tonal'} onPress={reset}>New claim</Button>
              {suggestedDraft ? (
                <>
                  {draft === empty ? <Button mode="outlined" disabled={busy} onPress={() => {
                    setEditingBase(current.baseHash);
                    setDraft({ ...suggestedDraft, closesOn: suggestedDraft.closesOn ?? '' });
                  }}>Load prepared draft</Button> : null}
                  <Button onPress={() => void Linking.openURL(suggestedDraft.sourceUrl)}>Open prepared draft source</Button>
                </>
              ) : null}
              {current.guide.claims.map((claim) => (
                <Button key={claim.id} mode={claimId === claim.id ? 'contained-tonal' : 'outlined'} onPress={() => {
                  setClaimId(claim.id);
                  setEditingBase(current.baseHash);
                  setDraft({ ...claim, closesOn: claim.closesOn ?? '' });
                  setRemove(false);
                }}>Edit {claim.statement}</Button>
              ))}
              {claimId ? <Checkbox.Item label="Propose removal" status={remove ? 'checked' : 'unchecked'} onPress={() => setRemove(!remove)} /> : null}
              {!remove ? (
                <>
                  <TextInput mode="outlined" label="Claim" accessibilityLabel="Claim" value={draft.statement} maxLength={500}
                    onChangeText={(statement) => edit({ statement })} />
                  <TextInput mode="outlined" label="Official source URL" accessibilityLabel="Official source URL" value={draft.sourceUrl} keyboardType="url"
                    autoCapitalize="none" maxLength={1000} onChangeText={(sourceUrl) => edit({ sourceUrl })} />
                  <TextInput mode="outlined" label="Source page or section" accessibilityLabel="Source page or section" value={draft.sourceLocation}
                    maxLength={150} onChangeText={(sourceLocation) => edit({ sourceLocation })} />
                  <Checkbox.Item label="Participation link" status={draft.participation ? 'checked' : 'unchecked'}
                    onPress={() => edit({ participation: !draft.participation, closesOn: '' })} />
                  {draft.participation ? <TextInput mode="outlined" label="Deadline (YYYY-MM-DD)" accessibilityLabel="Deadline (YYYY-MM-DD)"
                    value={draft.closesOn} maxLength={10} onChangeText={(closesOn) => edit({ closesOn })} /> : null}
                </>
              ) : null}
              <Button mode="contained" disabled={busy || !remove && !(draft.statement.trim() && draft.sourceUrl.trim() && draft.sourceLocation.trim())}
                onPress={() => void run(async () => {
                  await requestApi(route, {
                    ...draft, action: 'submit', issueId, claimId, baseHash: editingBase || current.baseHash, remove,
                  });
                  reset();
                  return 'Issue claim added to the review queue.';
                })}>Queue issue claim</Button>
            </>
          ) : null}
        </Card.Content>
      </Card>
      {proposals.map((item) => <ClaimProposal key={item.id} item={item} busy={busy} run={run} />)}
      {sources ? (
        <Card style={styles.card}>
          <Card.Content style={styles.fields}>
            <Text variant="titleLarge">Official source changes</Text>
            <Text>{sources.watches.enabled} of {sources.watches.registered} sources enabled
              {sources.watches.manual ? ` · ${sources.watches.manual} need a manual check` : ''}</Text>
            {sources.manual.map((watch) => (
              <Button key={watch.id} onPress={() => void Linking.openURL(watch.sourceUrl)}>Check manually: {watch.issueTitle}</Button>
            ))}
            {!sources.changes.length ? <Text>No source changes are awaiting review.</Text> : null}
            {sources.changes.map((change) => (
              <View style={styles.fields} key={change.id}>
                <Text variant="titleMedium">{change.issueTitle}</Text>
                <Text>{change.kind === 'missing' ? 'Official page no longer found'
                  : change.kind === 'restored' ? 'Official page is available again' : 'Official page text or links changed'}
                  {' · '}{formatNewsDate(change.detectedAt)}</Text>
                <Button onPress={() => void Linking.openURL(change.sourceUrl)}>Open changed source</Button>
                <Button onPress={() => selectIssue(change.issueId)}>Select issue for claim review</Button>
                <Button disabled={busy} onPress={() => void run(async () => {
                  await requestApi(sourceRoute, { id: change.id, resolution: 'no-claim-change' });
                  return 'Source change reviewed with no claim update.';
                })}>No claim change</Button>
                <Button disabled={busy} onPress={() => void run(async () => {
                  await requestApi(sourceRoute, { id: change.id, resolution: 'claim-reviewed' });
                  return 'Source change marked reviewed.';
                })}>Claim review complete</Button>
              </View>
            ))}
          </Card.Content>
        </Card>
      ) : null}
    </View>
  );
}

function ClaimProposal({ item, busy, run }: { item: IssueClaimProposal; busy: boolean; run: ReviewAction }) {
  const [verified, setVerified] = useState(false);
  const [reason, setReason] = useState('');
  const show = (claim: IssueClaimDraft | null, missing: string) => claim ? (
    <>
      <Text>{claim.statement}</Text>
      <Text>{claim.sourceLocation}{claim.closesOn ? ` · Closes ${claim.closesOn}` : ''}</Text>
      <Text>{claim.participation ? 'Participation link' : 'Reference link'}</Text>
      <Button onPress={() => void Linking.openURL(claim.sourceUrl)}>Open official source</Button>
    </>
  ) : <Text>{missing}</Text>;

  return (
    <Card style={styles.card}>
      <Card.Content style={styles.fields}>
        <Text variant="titleMedium">{item.issueTitle}</Text>
        <Text variant="labelLarge">Previous claim</Text>
        {show(item.previous, 'New claim')}
        <Text variant="labelLarge">Proposed change</Text>
        {show(item.proposed, 'Remove this claim')}
        {item.stale ? <Text>The guide changed. Reject this proposal and submit it again against the current guide.</Text> : (
          <>
            <Checkbox.Item label="I checked the official source and the exact change" status={verified ? 'checked' : 'unchecked'}
              onPress={() => setVerified(!verified)} />
            <Button mode="contained" disabled={busy || !verified} onPress={() => void run(async () => {
              await requestApi(route, { id: item.id, action: 'approve', verified });
              return 'Claim approved and queued for publication.';
            })}>Approve issue change</Button>
          </>
        )}
        <TextInput mode="outlined" label="Rejection reason" accessibilityLabel="Issue claim rejection reason"
          value={reason} onChangeText={setReason} maxLength={400} />
        <Button mode="outlined" disabled={busy || !reason.trim()} onPress={() => void run(async () => {
          await requestApi(route, { id: item.id, action: 'reject', reason });
          return 'Issue claim rejected.';
        })}>Reject issue change</Button>
      </Card.Content>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1 },
  fields: { gap: spacing.sm },
});
