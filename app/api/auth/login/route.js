import { NextResponse } from 'next/server';
import { appUrl } from '@/lib/google';

// Old link: Google is now connected from Settings after signing in.
export async function GET() {
  return NextResponse.redirect(`${appUrl()}/api/google/connect`);
}
