import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { authUrl } from '@/lib/google';

export async function GET() {
  if (!process.env.GOOGLE_CLIENT_ID) return NextResponse.json({ error: 'GOOGLE_CLIENT_ID is not set yet' }, { status: 500 });
  const state = crypto.randomBytes(16).toString('hex');
  const res = NextResponse.redirect(authUrl(state));
  res.cookies.set('bp_state', state, { httpOnly: true, secure: true, sameSite: 'lax', maxAge: 600, path: '/' });
  return res;
}
