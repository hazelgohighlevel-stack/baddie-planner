import { NextResponse } from 'next/server';
import { exchangeCode, emailFromIdToken, appUrl } from '@/lib/google';
import { getDoc, putDoc } from '@/lib/db';
import { makeToken, SESSION_COOKIE } from '@/lib/session';

function back(msg) {
  return NextResponse.redirect(`${appUrl()}/?error=${encodeURIComponent(msg)}`);
}

export async function GET(req) {
  const u = new URL(req.url);
  const code = u.searchParams.get('code');
  const state = u.searchParams.get('state');
  if (u.searchParams.get('error')) return back('Google sign-in was cancelled.');
  if (!code || !state || state !== req.cookies.get('bp_state')?.value) return back('Sign-in expired. Please try again.');
  try {
    const tok = await exchangeCode(code);
    const { email, verified } = emailFromIdToken(tok.id_token);
    const allowed = (process.env.ALLOWED_EMAIL || '').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean);
    if (!verified || !allowed.includes(email)) return back(`${email} is not allowed to use this planner.`);
    const prev = (await getDoc('setting', 'google')) || {};
    await putDoc('setting', 'google', {
      id: 'google',
      email,
      refresh_token: tok.refresh_token || prev.refresh_token,
      scope: tok.scope,
      connectedAt: new Date().toISOString(),
    });
    const res = NextResponse.redirect(`${appUrl()}/`);
    res.cookies.set(SESSION_COOKIE, makeToken(email), { httpOnly: true, secure: true, sameSite: 'lax', maxAge: 30 * 86400, path: '/' });
    res.cookies.delete('bp_state');
    return res;
  } catch (e) {
    return back(e.message);
  }
}
