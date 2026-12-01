import { NextResponse } from 'next/server';
import { guard, fail } from '@/lib/guard';
import { gmailFull, isConnected } from '@/lib/google';

// Full email content and attachment list for the review tray and task view.
export async function GET(req) {
  const { error, owner } = await guard();
  if (error) return error;
  if (!(await isConnected(owner))) return fail('Connect your Google account in Settings first.', 400);
  const id = new URL(req.url).searchParams.get('id');
  if (!id || !/^[\w-]+$/.test(id)) return fail('Bad request', 400);
  try {
    return NextResponse.json(await gmailFull(owner, id));
  } catch (e) {
    return fail(e);
  }
}
