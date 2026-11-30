import { NextResponse } from 'next/server';
import { guard, fail } from '@/lib/guard';
import { syncGmail } from '@/lib/gmailSync';

export const maxDuration = 60;

export async function POST() {
  const { error } = await guard();
  if (error) return error;
  if (!process.env.GOOGLE_CLIENT_ID) return fail('Gmail is not connected yet.', 400);
  try {
    return NextResponse.json(await syncGmail());
  } catch (e) {
    return fail(e);
  }
}
