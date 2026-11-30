import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { getUserById } from './db';

export const SESSION_COOKIE = 'bp_session';
const secret = () => process.env.SESSION_SECRET || 'dev-secret-change-me';
const sign = (v) => crypto.createHmac('sha256', secret()).update(v).digest('base64url');

// pv = password version; changing the password signs out every other session.
export function makeToken(user) {
  const payload = Buffer.from(JSON.stringify({ uid: user.id, pv: user.pv || 1, exp: Date.now() + 30 * 864e5 })).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

function readToken(token) {
  if (!token || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  const expected = sign(payload);
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const d = JSON.parse(Buffer.from(payload, 'base64url').toString());
    return d.exp > Date.now() ? d : null;
  } catch {
    return null;
  }
}

export async function currentUser() {
  const jar = await cookies();
  const t = readToken(jar.get(SESSION_COOKIE)?.value);
  if (!t) return null;
  const user = await getUserById(t.uid);
  if (!user || (user.pv || 1) !== t.pv) return null;
  return user;
}

export function setSessionCookie(res, user) {
  res.cookies.set(SESSION_COOKIE, makeToken(user), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 30 * 86400,
    path: '/',
  });
  return res;
}

// ---- passwords (scrypt) ----
export function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, 64);
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export function checkPassword(pw, stored) {
  if (!stored || typeof pw !== 'string') return false;
  const [, s, h] = stored.split('$');
  const want = Buffer.from(h, 'base64');
  const got = crypto.scryptSync(pw, Buffer.from(s, 'base64'), want.length);
  return crypto.timingSafeEqual(want, got);
}

export function passwordProblem(pw) {
  if (typeof pw !== 'string' || pw.length < 8) return 'Use at least 8 characters for your password.';
  if (pw.length > 200) return 'That password is too long.';
  return null;
}

export function publicUser(u) {
  return { id: u.id, name: u.name, email: u.email };
}
