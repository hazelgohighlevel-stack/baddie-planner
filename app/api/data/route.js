import { NextResponse } from 'next/server';
import { guard, fail } from '@/lib/guard';
import { listDocs, getDoc, putDoc, deleteDoc, getSettings, usingLocalStore } from '@/lib/db';
import { ensureClientFolder } from '@/lib/google';
import { notifyTask } from '@/lib/notify';

const WRITABLE = ['client', 'project', 'task', 'inbox', 'setting'];

export async function GET() {
  const { error } = await guard();
  if (error) return error;
  try {
    const [clients, projects, tasks, inbox, settings, google, drive] = await Promise.all([
      listDocs('client'), listDocs('project'), listDocs('task'), listDocs('inbox'),
      getSettings(), getDoc('setting', 'google'), getDoc('setting', 'drive'),
    ]);
    return NextResponse.json({
      clients, projects, tasks,
      inbox: inbox.filter((m) => m.status === 'pending').sort((a, b) => (b.date || '').localeCompare(a.date || '')),
      settings,
      account: { email: google?.email || null, driveRoot: drive?.rootUrl || null, localStore: usingLocalStore, googleReady: !!process.env.GOOGLE_CLIENT_ID },
    });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req) {
  const { error } = await guard();
  if (error) return error;
  try {
    const { kind, doc } = await req.json();
    if (!WRITABLE.includes(kind) || !doc?.id) return fail('Bad request', 400);
    if (kind === 'setting' && doc.id !== 'main') return fail('Bad request', 400);
    const warnings = [];
    let saved = { ...doc, updatedAt: new Date().toISOString() };

    if (kind === 'client' && process.env.GOOGLE_CLIENT_ID && !saved.driveFolderId) {
      try { saved = await ensureClientFolder(saved); } catch (e) { warnings.push(`Drive folder not created: ${e.message}`); }
    }

    if (kind === 'task') {
      const prev = await getDoc('task', doc.id);
      const assigneeChanged = saved.assignee && saved.assignee !== prev?.assignee;
      // Reset reminder flags if the finish time moved.
      if (prev && prev.finish !== saved.finish) saved.notified = { ...(saved.notified || {}), dueTomorrow: null, overdue: null };
      if (assigneeChanged && saved.status !== 'done' && process.env.GOOGLE_CLIENT_ID) {
        try {
          const client = saved.clientId ? await getDoc('client', saved.clientId) : null;
          await notifyTask('assigned', saved, client);
          saved.notified = { ...(saved.notified || {}), assigned: saved.assignee };
        } catch (e) {
          warnings.push(`Email to ${saved.assignee} not sent: ${e.message}`);
        }
      }
    }

    await putDoc(kind, doc.id, saved);
    return NextResponse.json({ doc: saved, warnings });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(req) {
  const { error } = await guard();
  if (error) return error;
  const u = new URL(req.url);
  const kind = u.searchParams.get('kind');
  const id = u.searchParams.get('id');
  if (!WRITABLE.includes(kind) || !id || kind === 'setting') return fail('Bad request', 400);
  await deleteDoc(kind, id);
  return NextResponse.json({ ok: true });
}
