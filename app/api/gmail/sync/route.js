import { NextResponse } from 'next/server';
import { guard, fail } from '@/lib/guard';
import { syncGmail } from '@/lib/gmailSync';
import { isConnected } from '@/lib/google';

export const maxDuration = 60;

export async function POST() {
  const { error, owner } = await guard();
  if (error) return error;
  if (!(await isConnected(owner))) return fail('Connect your Google account in Settings to check Gmail.', 400);
  try {
    return NextResponse.json(await syncGmail(owner));
  } catch (e) {
    return fail(e);
  }
}
