import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { guard, fail } from '@/lib/guard';
import { gmailFull, isConnected } from '@/lib/google';
import { suggestTasks } from '@/lib/suggest';

export const maxDuration = 60;

// Proposes tasks for one email.
export async function POST(req) {
  const { error, owner } = await guard();
  if (error) return error;
  if (!(await isConnected(owner))) return fail('Connect your Google account in Settings first.', 400);
  try {
    const { id } = await req.json();
    if (!id || !/^[\w-]+$/.test(id)) return fail('Bad request', 400);
    const m = await gmailFull(owner, id);
    const oidc = (await headers()).get('x-vercel-oidc-token');
    return NextResponse.json(await suggestTasks(m, oidc));
  } catch (e) {
    return fail(e);
  }
}
