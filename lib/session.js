import crypto from 'node:crypto';
import { cookies } from 'next/headers';

const NAME = 'bp_session';
const secret = () => process.env.SESSION_SECRET || 'dev-secret-change-me';

function sign(value) {
  return crypto.createHmac('sha256', secret()).update(value).digest('base64url');
}

export function makeToken(email) {
  const payload = Buffer.from(JSON.stringify({ email, exp: Date.now() + 30 * 864e5 })).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

export function readToken(token) {
  if (!token || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  const expected = sign(payload);
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
    if (data.exp < Date.now()) return null;
    return data;
  } catch {
    return null;
  }
}

export async function currentUser() {
  // Local development without Google keys: treat as signed in.
  if (!process.env.GOOGLE_CLIENT_ID && process.env.NODE_ENV !== 'production') return { email: 'dev@local', dev: true };
  const jar = await cookies();
  return readToken(jar.get(NAME)?.value);
}

export const SESSION_COOKIE = NAME;
