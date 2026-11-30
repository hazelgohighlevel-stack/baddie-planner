import { NextResponse } from 'next/server';
import { guard } from '@/lib/guard';
import { getDoc, putDoc } from '@/lib/db';

export async function POST() {
  const { error, owner } = await guard();
  if (error) return error;
  const g = await getDoc(owner, 'setting', 'google');
  if (g?.refresh_token) {
    await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(g.refresh_token)}`, { method: 'POST' }).catch(() => {});
  }
  await putDoc(owner, 'setting', 'google', { id: 'google', refresh_token: null, email: null, disconnectedAt: new Date().toISOString() });
  return NextResponse.json({ ok: true });
}
