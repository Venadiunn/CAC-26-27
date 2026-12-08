import { useEffect, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { MailCheck } from 'lucide-react-native';
import { Button, Text, TextInput } from '../components/ui';
import { useAuth } from '../lib/auth-context';
import { accountDestination, authErrorMessage, verificationCode } from '../lib/auth-flow';
import { colors, radii } from '../theme';

export default function VerifyEmailScreen() {
  const router = useRouter();
  const { next: destination } = useLocalSearchParams<{ next?: string }>();
  const next = accountDestination(destination);
  const { pendingEmail, verifyEmail, resendCode, session, loading } = useAuth();
  const [email, setEmail] = useState('');
  const address = email.trim() || pendingEmail;
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [wait, setWait] = useState(60);
  useEffect(() => {
    if (!loading && session) router.replace({ pathname: '/complete-account', params: { next } });
  }, [session, loading, router, next]);
  useEffect(() => {
    if (!wait) return;
    const timer = setTimeout(() => setWait((value) => Math.max(0, value - 1)), 1000);
    return () => clearTimeout(timer);
  }, [wait]);
  const verify = async () => {
    setBusy(true); setError(''); setNotice('');
    try { await verifyEmail(address, verificationCode(code)); }
    catch (cause) { setError(authErrorMessage(cause)); }
    finally { setBusy(false); }
  };
  const resend = async () => {
    setBusy(true); setError(''); setNotice('');
    try { await resendCode(address); setWait(60); setNotice('A new code was sent. Use the most recent email.'); }
    catch (cause) { setError(authErrorMessage(cause)); }
    finally { setBusy(false); }
  };
  return <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
    <View style={styles.card}>
      <MailCheck size={36} color={colors.primary} />
      <Text variant="headlineSmall">Check your email</Text>
      <Text>Enter the verification code sent to {address || 'your email address'} to confirm your account.</Text>
      {!pendingEmail ? <TextInput label="Email address" accessibilityLabel="Verification email address" value={email}
        onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" /> : null}
      <TextInput label="Verification code" accessibilityLabel="Email verification code" value={code}
        onChangeText={(value) => setCode(verificationCode(value).replace(/\D/g, '').slice(0, 10))}
        autoComplete="one-time-code" textContentType="oneTimeCode" keyboardType="number-pad" autoFocus
        onSubmitEditing={() => { if (code.length >= 6 && !busy) void verify(); }} />
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      {notice ? <Text accessibilityLiveRegion="polite">{notice}</Text> : null}
      <Button mode="contained" disabled={busy || !address || !/^\d{6,10}$/.test(code)} loading={busy} onPress={() => void verify()}>Verify and continue</Button>
      <Text style={styles.hint}>Check your spam folder too. Keep this code private.</Text>
      <Button mode="outlined" disabled={busy || wait > 0 || !address} onPress={() => void resend()}>
        {wait > 0 ? `Resend code in ${wait}s` : 'Resend code'}
      </Button>
      <Button onPress={() => router.replace({ pathname: '/auth', params: { mode: 'sign-up', next } })}>Use a different email</Button>
      <Button onPress={() => router.replace({ pathname: '/auth', params: { next } })}>Back to sign in</Button>
    </View>
  </ScrollView>;
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, backgroundColor: colors.background, padding: 20, justifyContent: 'center' },
  card: { width: '100%', maxWidth: 480, alignSelf: 'center', backgroundColor: colors.surface,
    borderWidth: 1, borderColor: colors.border, borderRadius: radii.lg, padding: 24, gap: 16 },
  hint: { color: colors.textSoft, fontSize: 14 },
  error: { color: colors.danger },
});
