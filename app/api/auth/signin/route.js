import { NextResponse } from 'next/server';
import { getUserByEmail, saveUser } from '@/lib/db';
import { checkPassword, setSessionCookie, publicUser } from '@/lib/session';

const WRONG = 'That email and password don\'t match.';

export async function POST(req) {
  const { email, password } = await req.json().catch(() => ({}));
  const user = email ? await getUserByEmail(String(email).trim()) : null;
  if (!user) return NextResponse.json({ error: WRONG }, { status: 401 });
  if (user.lockUntil && new Date(user.lockUntil) > new Date()) {
    return NextResponse.json({ error: 'Too many tries. Wait 10 minutes or reset your password.' }, { status: 429 });
  }
  if (!checkPassword(password, user.password)) {
    const fails = (user.fails || 0) + 1;
    await saveUser({ ...user, fails: fails >= 5 ? 0 : fails, lockUntil: fails >= 5 ? new Date(Date.now() + 10 * 60e3).toISOString() : null });
    return NextResponse.json({ error: WRONG }, { status: 401 });
  }
  const fresh = { ...user, fails: 0, lockUntil: null, lastLogin: new Date().toISOString() };
  await saveUser(fresh);
  return setSessionCookie(NextResponse.json({ user: publicUser(fresh) }), fresh);
}
