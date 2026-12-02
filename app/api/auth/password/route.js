import { NextResponse } from 'next/server';
import { currentUser, checkPassword, hashPassword, passwordProblem, setSessionCookie, publicUser } from '@/lib/session';
import { saveUser } from '@/lib/db';

// Change password while signed in. Signs out every other device.
export async function POST(req) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  const { current, password } = await req.json().catch(() => ({}));
  if (!current || !checkPassword(String(current), user.password)) {
    return NextResponse.json({ error: 'Your current password is not right.' }, { status: 400 });
  }
  const bad = passwordProblem(password);
  if (bad) return NextResponse.json({ error: bad }, { status: 400 });
  if (String(password) === String(current)) return NextResponse.json({ error: 'Pick a new password that is different from the current one.' }, { status: 400 });
  const updated = await saveUser({ ...user, password: hashPassword(String(password)), pv: (user.pv || 1) + 1, fails: 0, lockUntil: null });
  return setSessionCookie(NextResponse.json({ user: publicUser(updated) }), updated);
}
