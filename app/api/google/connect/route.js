import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { authUrl, appUrl, googleConfigured } from '@/lib/google';
import { currentUser } from '@/lib/session';

export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.redirect(`${appUrl()}/`);
  if (!googleConfigured()) return NextResponse.redirect(`${appUrl()}/?view=settings&error=${encodeURIComponent('Google connection is not available yet.')}`);
  const state = crypto.randomBytes(16).toString('hex');
  const res = NextResponse.redirect(authUrl(state, user.email));
  res.cookies.set('bp_state', state, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', maxAge: 600, path: '/' });
  return res;
}
