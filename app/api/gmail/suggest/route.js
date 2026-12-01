import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { guard, fail } from '@/lib/guard';
import { gmailFull, gmailAttachment, isConnected } from '@/lib/google';
import { getDoc, putDoc } from '@/lib/db';

const DAILY = Number(process.env.AI_DAILY_LIMIT || 20);
import { suggestTasks, basicSuggest } from '@/lib/suggest';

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
    // Per-user daily cap so one account can't use up the shared free AI credit.
    const day = new Date().toISOString().slice(0, 10);
    const usage = (await getDoc(owner, 'setting', 'aiUsage')) || {};
    const used = usage.day === day ? usage.count || 0 : 0;
    const oidc = used < DAILY ? (await headers()).get('x-vercel-oidc-token') : null;
    const result = used < DAILY ? await suggestTasks(m, files, oidc) : { tasks: basicSuggest(m.subject, m.text || ''), source: 'basic' };
    if (result.source === 'ai') await putDoc(owner, 'setting', 'aiUsage', { id: 'aiUsage', day, count: used + 1 });
    if (used >= DAILY) result.aiError = `daily limit of ${DAILY} smart suggestions reached, it resets tomorrow`;
    return NextResponse.json(result);
  } catch (e) {
    return fail(e);
  }
}
