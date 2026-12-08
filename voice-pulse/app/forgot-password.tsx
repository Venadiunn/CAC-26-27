import { useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Button, TextInput } from '../components/ui';
import AccountForm from '../components/AccountForm';
import { useAuth } from '../lib/auth-context';
import { accountDestination, authErrorMessage } from '../lib/auth-flow';

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ next?: string }>();
  const next = accountDestination(params.next);
  const { requestReset, isConfigured, loading } = useAuth();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async () => {
    if (busy) return;
    setBusy(true); setError('');
    try { await requestReset(email.trim()); router.replace({ pathname: '/reset-password', params: { next } }); }
    catch (cause) { setError(authErrorMessage(cause)); }
    finally { setBusy(false); }
  };
  return <AccountForm title="Reset your password"
    description="Enter the email address linked to your account. If an account exists, we’ll send a password-reset code. Gmail and other email providers are supported."
    error={error}>
    <TextInput label="Account email address" accessibilityLabel="Password reset email address" value={email}
      onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
    <Button mode="contained" loading={busy} disabled={busy || loading || !isConfigured || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())}
      onPress={() => void submit()}>Send reset code</Button>
    <Button disabled={busy} onPress={() => router.replace({ pathname: '/auth', params: { next } })}>Back to sign in</Button>
  </AccountForm>;
}
