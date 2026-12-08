export function accountDestination(value: unknown): string {
  if (typeof value !== 'string' || value.length > 2048 || /[\\\r\n]/.test(value)) return '/helper';
  if (!/^\/(helper|companion|advocacy|dashboard|issues|story)(\/|\?|$)/.test(value)) return '/helper';
  return value;
}

export function verificationCode(value: string): string {
  return value.replace(/\s/g, '');
}

export function authErrorMessage(error: unknown): string {
  const code = error && typeof error === 'object' && 'code' in error ? error.code : '';
  if (code === 'otp_expired') return 'That code is invalid or has expired. Check your latest email or request a new code.';
  if (code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit') return 'Too many attempts. Please wait before trying again.';
  if (code === 'email_address_not_authorized') return 'Email delivery is temporarily unavailable. Please try again later.';
  if (code === 'invalid_credentials') return 'The email or username and password do not match. Please try again.';
  if (code === 'same_password') return 'Choose a password different from your current password.';
  return error instanceof Error ? error.message : 'Could not complete this request. Please try again.';
}
