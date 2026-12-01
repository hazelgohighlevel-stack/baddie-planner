import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { guard, fail } from '@/lib/guard';
import { gmailFull, gmailAttachment, isConnected } from '@/lib/google';
import { suggestTasks } from '@/lib/suggest';

export const maxDuration = 60;

// Proposes tasks for one email, reading its PDF and text attachments too.
export async function POST(req) {
  const { error, owner } = await guard();
  if (error) return error;
  if (!(await isConnected(owner))) return fail('Connect your Google account in Settings first.', 400);
  try {
    const { id } = await req.json();
    if (!id || !/^[\w-]+$/.test(id)) return fail('Bad request', 400);
    const m = await gmailFull(owner, id);
    const readable = m.attachments
      .map((a) => ({ ...a, kind: /pdf/i.test(a.mimeType) || /\.pdf$/i.test(a.name) ? 'pdf' : /^text\/|csv|markdown/i.test(a.mimeType) || /\.(txt|csv|md)$/i.test(a.name) ? 'text' : null }))
      .filter((a) => a.kind && a.size < 8 * 1048576)
      .slice(0, 3);
    const files = [];
    for (const a of readable) {
      try { files.push({ name: a.name, kind: a.kind, data: await gmailAttachment(owner, id, a.id) }); } catch {}
    }
    const oidc = (await headers()).get('x-vercel-oidc-token');
    return NextResponse.json(await suggestTasks(m, files, oidc));
  } catch (e) {
    return fail(e);
  }
}
