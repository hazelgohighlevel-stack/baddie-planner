import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { getUserByEmail, saveUser, usingLocalStore } from '@/lib/db';
import { hashPassword, passwordProblem, setSessionCookie, publicUser } from '@/lib/session';

export async function POST(req) {
  if (usingLocalStore && process.env.NODE_ENV === 'production') {
    return NextResponse.json({ error: 'Sign-ups open soon. The planner is still being set up.' }, { status: 503 });
  }
  const { name, email, password } = await req.json().catch(() => ({}));
  const e = String(email || '').trim().toLowerCase();
  const n = String(name || '').trim().slice(0, 80);
  if (!n) return NextResponse.json({ error: 'Please enter your name.' }, { status: 400 });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return NextResponse.json({ error: 'Please enter a valid email.' }, { status: 400 });
  const bad = passwordProblem(password);
  if (bad) return NextResponse.json({ error: bad }, { status: 400 });
  if (await getUserByEmail(e)) return NextResponse.json({ error: 'An account with this email already exists. Sign in instead.' }, { status: 409 });
  const user = await saveUser({
    id: crypto.randomUUID(),
    name: n,
    email: e,
    password: hashPassword(password),
    pv: 1,
    createdAt: new Date().toISOString(),
  });
  return setSessionCookie(NextResponse.json({ user: publicUser(user) }), user);
}
