import { useState } from 'react';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { Button, Text, TextInput } from '../components/ui';
import BackButton from '../components/BackButton';
import { accountDestination, authErrorMessage } from '../lib/auth-flow';
import { useAuth } from '../lib/auth-context';
import { colors, radii, shadows, spacing } from '../theme';

export default function AuthScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ mode?: string; next?: string; reset?: string }>();
  const next = accountDestination(params.next);
  const auth = useAuth();
  const [mode, setMode] = useState<'sign-in' | 'sign-up'>(params.mode === 'sign-up' ? 'sign-up' : 'sign-in');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState(params.reset === 'done' ? 'Password updated. Sign in with your new password.' : '');
  const submit = async () => {
    if (busy) return;
    setBusy(true); setError(''); setMessage('');
    try {
      if (mode === 'sign-in') {
        await auth.signIn(identifier.trim(), password);
        setPassword('');
        router.replace({ pathname: '/complete-account', params: { next } });
      } else {
        await auth.startSignUp(identifier.trim());
        router.replace({ pathname: '/verify-email', params: { next } });
      }
    } catch (cause) {
      if (cause && typeof cause === 'object' && 'code' in cause && cause.code === 'email_not_confirmed' && identifier.includes('@')) {
        try {
          await auth.resendCode(identifier.trim()); setPassword('');
          router.push({ pathname: '/verify-email', params: { next } });
        } catch (resendError) { setError(authErrorMessage(resendError)); }
      } else setError(authErrorMessage(cause));
    } finally { setBusy(false); }
  };
  const signOut = async () => {
    setBusy(true); setError('');
    try { await auth.signOut(); setMessage('You are signed out.'); }
    catch (cause) { setError(authErrorMessage(cause)); }
    finally { setBusy(false); }
  };
  const disabled = !auth.isConfigured || auth.loading || busy || !identifier.trim() || (mode === 'sign-in' && !password);
  return <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    <View style={styles.innerWidth}>
      <BackButton />
      <Text variant="headlineSmall" style={styles.heading}>VOICE Pulse account</Text>
      <Text style={styles.subtitle}>Use Civic Helper and keep your saved issues and drafts together.</Text>
      <View style={styles.formCard}>
        {!auth.isConfigured ? <Text style={styles.error}>{auth.configurationError}</Text> : null}
        {auth.loading ? <ActivityIndicator color={colors.primary} /> : null}
        {auth.session ? <>
          <Text style={styles.status}>Signed in as {auth.profile?.username || auth.session.user.email || 'your account'}</Text>
          {auth.accountLoading ? <ActivityIndicator color={colors.primary} /> : auth.accountError ? <>
            <Text accessibilityRole="alert" style={styles.error}>{auth.accountError}</Text>
            <Button onPress={() => void auth.refreshAccount().catch(() => undefined)}>Retry account check</Button>
          </> : <>
            <Button mode="contained" onPress={() => auth.profile?.completed_at ? router.dismissTo(next as Href)
              : router.replace({ pathname: '/complete-account', params: { next } })}>
              {auth.profile?.completed_at ? 'Continue' : 'Finish account setup'}
            </Button>
            {auth.profile?.completed_at && !auth.profile.username ? <Button onPress={() => router.push({ pathname: '/complete-account', params: { next, addUsername: 'true' } })}>Add a username</Button> : null}
          </>}
          {auth.syncing ? <Text style={styles.status}>Importing existing local saves...</Text> : null}
          {auth.syncError ? <>
            <Text style={styles.error}>Local data sync is incomplete. Your local data has been kept. {auth.syncError}</Text>
            <Button onPress={() => void auth.retryLocalSync().catch(() => undefined)}>Retry sync</Button>
          </> : null}
          <Button mode="outlined" onPress={() => void signOut()} loading={busy} disabled={busy}>Sign out</Button>
        </> : <>
          <Text variant="titleLarge">{mode === 'sign-up' ? 'Create your account' : 'Welcome back'}</Text>
          {mode === 'sign-up' ? <Text style={styles.subtitle}>First verify your email with a code. Then choose your username and password. Gmail and other email providers are supported.</Text> : null}
          <TextInput label={mode === 'sign-up' ? 'Email address' : 'Username or email address'}
            accessibilityLabel={mode === 'sign-up' ? 'Email address' : 'Username or email address'}
            value={identifier} onChangeText={setIdentifier} autoCapitalize="none"
            autoComplete={mode === 'sign-up' ? 'email' : 'username'} keyboardType={mode === 'sign-up' ? 'email-address' : 'default'} />
          {mode === 'sign-in' ? <>
            <TextInput label="Password" accessibilityLabel="Password" value={password} onChangeText={setPassword}
              secureTextEntry autoComplete="current-password" onSubmitEditing={() => { if (!disabled) void submit(); }} />
            <Button mode="text" disabled={busy} onPress={() => { setPassword(''); router.push({ pathname: '/forgot-password', params: { next } }); }}>Forgot password?</Button>
          </> : null}
          <Button mode="contained" disabled={disabled} loading={busy} onPress={() => void submit()}>
            {mode === 'sign-in' ? 'Sign in' : 'Send verification code'}
          </Button>
          <Button mode="text" disabled={busy} onPress={() => { setMode(mode === 'sign-in' ? 'sign-up' : 'sign-in'); setIdentifier(''); setPassword(''); setError(''); setMessage(''); }}>
            {mode === 'sign-in' ? 'Create an account' : 'Already have an account? Sign in'}
          </Button>
        </>}
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        {message ? <Text accessibilityLiveRegion="polite" style={styles.status}>{message}</Text> : null}
      </View>
    </View>
  </ScrollView>;
}
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1, justifyContent: 'center', paddingVertical: spacing.lg },
  innerWidth: { width: '100%', maxWidth: 520, alignSelf: 'center', padding: spacing.md },
  heading: { color: colors.text, fontWeight: '700', marginTop: spacing.md, fontSize: 28, lineHeight: 34 },
  subtitle: { color: colors.textSoft, lineHeight: 22, marginTop: 8, marginBottom: spacing.md },
  formCard: { gap: 16, backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radii.lg, padding: spacing.lg, ...shadows.card },
  status: { color: colors.success, lineHeight: 21 },
  error: { color: colors.danger, lineHeight: 21 },
});
