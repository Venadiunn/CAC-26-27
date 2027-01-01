import { useEffect, useState } from 'react';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { ActivityIndicator } from 'react-native';
import { Button, Text, TextInput } from '../components/ui';
import { useInterests } from '../lib/interest-context';
import AccountForm from '../components/AccountForm';
import { useAuth } from '../lib/auth-context';
import { accountDestination, authErrorMessage } from '../lib/auth-flow';
import { normalizeUsername, validUsername } from '../lib/account-client';

export default function CompleteAccountScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ next?: string; addUsername?: string }>();
  const next = accountDestination(params.next);
  const auth = useAuth();
  const prefs = useInterests();
  const [personalize, setPersonalize] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (auth.loading || auth.accountLoading || busy || personalize) return;
    if (!auth.session) router.replace({ pathname: '/auth', params: { mode: 'sign-up', next } });
    else if (auth.profile?.completed_at && (params.addUsername !== 'true' || auth.profile.username)) router.dismissTo(next as Href);
  }, [auth.loading, auth.accountLoading, auth.session, auth.profile, busy, params.addUsername, next, router, personalize]);
  const submit = async () => {
    if (busy) return;
    if (password !== confirmation) { setError('Your passwords do not match.'); return; }
    setBusy(true); setError('');
    try {
      await auth.completeAccount(username, password);
      setPassword(''); setConfirmation('');
      if (params.addUsername === 'true' || prefs.chosen) router.dismissTo(next as Href);
      else setPersonalize(true);
    } catch (cause) { setError(authErrorMessage(cause)); }
    finally { setBusy(false); }
  };
  if (personalize && auth.session) return <AccountForm title="Personalize your dashboard"
    description="Pick interests to see those topics first, or continue and choose later." error="">
    <Button mode="contained" onPress={() => router.replace({ pathname: '/interests', params: { next } })}>Choose interests</Button>
    <Button onPress={() => router.dismissTo(next as Href)}>Skip for now</Button>
  </AccountForm>;
  return <AccountForm title="Finish your account"
    description="Your email is verified. Choose a username and password to sign in."
    error={error || auth.accountError}>
    {auth.loading || auth.accountLoading ? <ActivityIndicator accessibilityLabel="Loading account" /> : auth.session ? <>
      <Text>Verified email: {auth.session.user.email}</Text>
      {auth.accountError ? <Button onPress={() => void auth.refreshAccount().catch(() => undefined)}>Retry account check</Button> : <>
        <TextInput label="Username" accessibilityLabel="Choose a username" value={username} onChangeText={setUsername}
          autoCapitalize="none" autoComplete="username-new" maxLength={24} />
        <Text>Use 3–24 letters, numbers or underscores. Start with a letter. Usernames are not case-sensitive.</Text>
        <TextInput label="Password" accessibilityLabel="Choose a password" value={password} onChangeText={setPassword}
          secureTextEntry autoComplete="new-password" />
        <Text>Use at least 8 characters. A longer, unique password is best.</Text>
        <TextInput label="Confirm password" accessibilityLabel="Confirm your password" value={confirmation}
          onChangeText={setConfirmation} secureTextEntry autoComplete="new-password" />
        <Button mode="contained" loading={busy}
          disabled={busy || !validUsername(normalizeUsername(username)) || password.length < 8 || !confirmation}
          onPress={() => void submit()}>Finish account setup</Button>
      </>}
      <Button disabled={busy} onPress={() => router.replace({ pathname: '/auth', params: { next } })}>Back to account</Button>
    </> : <Text>Verify your email before choosing a username and password.</Text>}
  </AccountForm>;
}
