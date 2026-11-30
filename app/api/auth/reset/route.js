import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { getReset, dropReset, getUserById, saveUser } from '@/lib/db';
import { hashPassword, passwordProblem, setSessionCookie, publicUser } from '@/lib/session';

export async function POST(req) {
  const { token, password } = await req.json().catch(() => ({}));
  if (!token) return NextResponse.json({ error: 'This reset link is not valid.' }, { status: 400 });
  const hash = crypto.createHash('sha256').update(String(token)).digest('hex');
  const r = await getReset(hash);
  if (!r || r.exp < Date.now()) return NextResponse.json({ error: 'This reset link has expired. Ask for a new one.' }, { status: 400 });
  const bad = passwordProblem(password);
  if (bad) return NextResponse.json({ error: bad }, { status: 400 });
  const user = await getUserById(r.userId);
  if (!user) return NextResponse.json({ error: 'Account not found.' }, { status: 404 });
  const updated = await saveUser({ ...user, password: hashPassword(password), pv: (user.pv || 1) + 1, fails: 0, lockUntil: null });
  await dropReset(hash);
  return setSessionCookie(NextResponse.json({ user: publicUser(updated) }), updated);
}
