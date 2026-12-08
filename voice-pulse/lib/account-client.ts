import type { SupabaseClient } from '@supabase/supabase-js';

export type AccountProfile = { username: string | null; completed_at: string };
export const normalizeUsername = (value: string) => value.trim().toLowerCase();
export const validUsername = (value: string) => /^[a-z][a-z0-9_]{2,23}$/.test(value);

export async function requestAccountCode(client: SupabaseClient, email: string) {
  const { error } = await client.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: true } });
  if (error) throw error;
}

export async function signInAccount(client: SupabaseClient, identifier: string, password: string) {
  const login = identifier.trim();
  if (login.includes('@')) {
    const { error } = await client.auth.signInWithPassword({ email: login, password });
    if (error) throw error;
    return;
  }
  const username = normalizeUsername(login);
  if (!validUsername(username)) throw new Error('Enter your username or email address and password.');
  const { data, error } = await client.functions.invoke('username-signin', { body: { username, password } });
  if (error) {
    let status = 0;
    if ('context' in error && error.context instanceof Response) status = error.context.status;
    if (status === 429) throw Object.assign(new Error('Too many attempts. Wait a minute and try again.'), { code: 'over_request_rate_limit' });
    if (status === 401) throw new Error('The username or password is incorrect.');
    throw new Error('Sign-in is temporarily unavailable. Please try again.');
  }
  if (!data?.access_token || !data?.refresh_token) throw new Error('Could not start your session. Please try again.');
  const { error: sessionError } = await client.auth.setSession({ access_token: data.access_token, refresh_token: data.refresh_token });
  if (sessionError) throw sessionError;
}

export async function finishAccount(client: SupabaseClient, usernameInput: string, password: string) {
  const username = normalizeUsername(usernameInput);
  if (!validUsername(username)) throw new Error('Use 3–24 letters, numbers or underscores, starting with a letter.');
  if (password.length < 8) throw new Error('Use a password with at least 8 characters.');
  // Auth handles hashing and password policy. The database only accepts a
  // username after independently confirming email ownership and a set password.
  const { error: passwordError } = await client.auth.updateUser({ password });
  if (passwordError && passwordError.code !== 'same_password') throw passwordError;
  const { error } = await client.rpc('set_account_username', { requested_username: username });
  if (error?.code === '23505') throw new Error('That username is taken. Choose another username.');
  if (error) throw new Error('Your password was saved, but account setup is incomplete. Please try choosing a username again.');
}

export async function loadAccountProfile(client: SupabaseClient, userId: string): Promise<AccountProfile | null> {
  const { data, error } = await client.from('account_profiles').select('username,completed_at').eq('user_id', userId).maybeSingle();
  if (error) throw new Error('Could not load your account. Please retry.');
  return data;
}

export async function verifyRecoveryCode(client: SupabaseClient, email: string, token: string) {
  const { data, error } = await client.auth.verifyOtp({ email, token, type: 'recovery' });
  if (error) throw error;
  if (!data.session) throw new Error('Could not verify this reset request. Request a new code.');
}

export async function replaceRecoveredPassword(client: SupabaseClient, password: string, verified: boolean) {
  if (!verified) throw new Error('Verify your password-reset code first.');
  if (password.length < 8) throw new Error('Use at least 8 characters.');
  const { error } = await client.auth.updateUser({ password });
  if (error) throw error;
  const { error: signOutError } = await client.auth.signOut({ scope: 'global' });
  if (signOutError) throw new Error('Your password was changed. Please sign out and sign in with your new password.');
}
