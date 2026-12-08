import { useEffect, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Button, Text, TextInput } from '../components/ui';
import AccountForm from '../components/AccountForm';
import { useAuth } from '../lib/auth-context';
import { accountDestination, authErrorMessage, verificationCode } from '../lib/auth-flow';

export default function ResetPasswordScreen() {
  const router = useRouter();
  const next = accountDestination(useLocalSearchParams<{ next?: string }>().next);
  const { pendingEmail, recoveryVerified, verifyReset, resetPassword, requestReset } = useAuth();
  const [email, setEmail] = useState('');
  const address = email.trim() || pendingEmail;
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [wait, setWait] = useState(60);
  useEffect(() => {
    if (!wait) return;
    const timer = setTimeout(() => setWait((n) => Math.max(0, n - 1)), 1000);
    return () => clearTimeout(timer);
  }, [wait]);
  const verify = async () => {
    if (busy) return;
    setBusy(true); setError('');
    try { await verifyReset(address, verificationCode(code)); setCode(''); }
    catch (cause) { setError(authErrorMessage(cause)); }
    finally { setBusy(false); }
  };
  const save = async () => {
    if (busy) return;
    if (password !== confirmation) { setError('Your passwords do not match.'); return; }
    setBusy(true); setError('');
    try {
      await resetPassword(password); setPassword(''); setConfirmation('');
      router.replace({ pathname: '/auth', params: { next, reset: 'done' } });
    } catch (cause) { setError(authErrorMessage(cause)); }
    finally { setBusy(false); }
  };
  const resend = async () => {
    setBusy(true); setError('');
    try { await requestReset(address); setWait(60); setNotice('If that address has an account, a new reset code has been sent. Use the latest email.'); }
    catch (cause) { setError(authErrorMessage(cause)); }
    finally { setBusy(false); }
  };
  return <AccountForm title={recoveryVerified ? 'Choose a new password' : 'Check your email'}
    description={recoveryVerified ? 'Your reset code is verified. Set a new password, then sign in again.'
      : `If an account exists for ${address || 'your email address'}, a reset code was sent. Check your spam folder too.`} error={error}>
    {recoveryVerified ? <>
      <TextInput label="New password" accessibilityLabel="New password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" />
      <Text>Use at least 8 characters and choose a unique password.</Text>
      <TextInput label="Confirm new password" accessibilityLabel="Confirm new password" value={confirmation} onChangeText={setConfirmation} secureTextEntry autoComplete="new-password" />
      <Button mode="contained" loading={busy} disabled={busy || password.length < 8 || !confirmation} onPress={() => void save()}>Update password</Button>
    </> : <>
      {!pendingEmail ? <TextInput label="Account email address" accessibilityLabel="Reset email address" value={email}
        onChangeText={setEmail} autoComplete="email" autoCapitalize="none" keyboardType="email-address" /> : null}
      <TextInput label="Password reset code" accessibilityLabel="Password reset code" value={code}
        onChangeText={(v) => setCode(verificationCode(v).replace(/\D/g, '').slice(0, 10))}
        autoComplete="one-time-code" textContentType="oneTimeCode" keyboardType="number-pad" />
      <Button mode="contained" loading={busy} disabled={busy || !address || !/^\d{6,10}$/.test(code)} onPress={() => void verify()}>Verify reset code</Button>
      <Button mode="outlined" disabled={busy || wait > 0 || !address} onPress={() => void resend()}>{wait ? `Resend code in ${wait}s` : 'Resend reset code'}</Button>
      {notice ? <Text accessibilityLiveRegion="polite">{notice}</Text> : null}
      <Button disabled={busy} onPress={() => router.replace({ pathname: '/forgot-password', params: { next } })}>Use a different email</Button>
    </>}
    <Button disabled={busy} onPress={() => router.replace({ pathname: '/auth', params: { next } })}>Back to sign in</Button>
  </AccountForm>;
}
