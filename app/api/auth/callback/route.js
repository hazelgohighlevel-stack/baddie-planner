import { NextResponse } from 'next/server';
import { exchangeCode, emailFromIdToken, appUrl } from '@/lib/google';
import { getDoc, putDoc } from '@/lib/db';
import { currentUser } from '@/lib/session';

const back = (q) => NextResponse.redirect(`${appUrl()}/?view=settings&${q}`);

// Google sends the user back here after they approve Gmail and Drive access.
export async function GET(req) {
  const user = await currentUser();
  if (!user) return NextResponse.redirect(`${appUrl()}/`);
  const u = new URL(req.url);
  const code = u.searchParams.get('code');
  const state = u.searchParams.get('state');
  if (u.searchParams.get('error')) return back(`error=${encodeURIComponent('Google connection was cancelled.')}`);
  if (!code || !state || state !== req.cookies.get('bp_state')?.value) return back(`error=${encodeURIComponent('That took too long. Please try again.')}`);
  try {
    const tok = await exchangeCode(code);
    const prev = (await getDoc(user.id, 'setting', 'google')) || {};
    await putDoc(user.id, 'setting', 'google', {
      id: 'google',
      email: emailFromIdToken(tok.id_token),
      refresh_token: tok.refresh_token || prev.refresh_token,
      scope: tok.scope,
      connectedAt: new Date().toISOString(),
    });
    const res = back('connected=1');
    res.cookies.delete('bp_state');
    return res;
  } catch (e) {
    return back(`error=${encodeURIComponent(e.message)}`);
  }
}
