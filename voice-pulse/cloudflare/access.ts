import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';

type Settings = {
  CF_ACCESS_TEAM_ORIGIN?: string;
  CF_ACCESS_AUD?: string;
  REVIEWER_EMAILS?: string;
};

const keys = new Map<string, JWTVerifyGetKey>();

export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get('Origin');
  return request.headers.get('Sec-Fetch-Site') !== 'cross-site'
    && (!origin || origin === new URL(request.url).origin);
}

export async function getIdentity(request: Request, env: Settings, keyForTests?: JWTVerifyGetKey) {
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  const issuer = env.CF_ACCESS_TEAM_ORIGIN;
  if (!token || token.length > 12_000 || !env.CF_ACCESS_AUD || !issuer
    || !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer)) return null;

  try {
    let key = keyForTests ?? keys.get(issuer);
    if (!key) {
      key = createRemoteJWKSet(new URL('/cdn-cgi/access/certs', issuer), { timeoutDuration: 4_000 });
      keys.set(issuer, key);
    }
    const { payload } = await jwtVerify(token, key, {
      issuer,
      audience: env.CF_ACCESS_AUD,
      algorithms: ['RS256'],
      requiredClaims: ['exp', 'sub'],
    });
    if (typeof payload.sub !== 'string' || !payload.sub || typeof payload.email !== 'string' || !payload.email) return null;
    const email = payload.email.trim().toLowerCase();
    const reviewers = (env.REVIEWER_EMAILS ?? '').split(',').map((item) => item.trim().toLowerCase()).filter(Boolean);
    return { subject: payload.sub, reviewer: reviewers.includes(email) };
  } catch {
    return null;
  }
}
