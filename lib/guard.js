import { NextResponse } from 'next/server';
import { currentUser } from './session';

export async function guard() {
  const user = await currentUser();
  if (!user) return { error: NextResponse.json({ error: 'Not signed in' }, { status: 401 }) };
  return { user, owner: user.id };
}

export function fail(e, status = 500) {
  return NextResponse.json({ error: e?.message || String(e) }, { status });
}
