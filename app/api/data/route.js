import { NextResponse } from 'next/server';
import { guard, fail } from '@/lib/guard';
import { listDocs, getDoc, putDoc, deleteDoc, getSettings, usingLocalStore } from '@/lib/db';
import { ensureClientFolder, isConnected, googleConfigured } from '@/lib/google';
import { notifyTask } from '@/lib/notify';
import { publicUser } from '@/lib/session';

const WRITABLE = ['client', 'project', 'task', 'inbox', 'setting', 'note'];

export async function GET() {
  const { error, user, owner } = await guard();
  if (error) return error;
  try {
    const [clients, projects, tasks, inbox, settings, google, drive, notes] = await Promise.all([
      listDocs(owner, 'client'), listDocs(owner, 'project'), listDocs(owner, 'task'), listDocs(owner, 'inbox'),
      getSettings(owner), getDoc(owner, 'setting', 'google'), getDoc(owner, 'setting', 'drive'), listDocs(owner, 'note'),
    ]);
    return NextResponse.json({
      clients, projects, tasks, notes,
      inbox: inbox.filter((m) => m.status === 'pending').sort((a, b) => (b.date || '').localeCompare(a.date || '')),
      settings,
      user: publicUser(user),
      account: {
        googleEmail: google?.refresh_token ? google.email : null,
        driveRoot: drive?.rootUrl || null,
        localStore: usingLocalStore,
        googleAvailable: googleConfigured(),
      },
    });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req) {
  const { error, owner } = await guard();
  if (error) return error;
  try {
    const { kind, doc } = await req.json();
    if (!WRITABLE.includes(kind) || !doc?.id) return fail('Bad request', 400);
    if (kind === 'setting' && doc.id !== 'main') return fail('Bad request', 400);
    const warnings = [];
    let saved = { ...doc, updatedAt: new Date().toISOString() };
    const connected = googleConfigured() && (await isConnected(owner));

    if (kind === 'client' && connected && !saved.driveFolderId) {
      try { saved = await ensureClientFolder(owner, saved); } catch (e) { warnings.push(`Drive folder not created: ${e.message}`); }
    }

    if (kind === 'task') {
      const prev = await getDoc(owner, 'task', doc.id);
      if (prev && prev.finish !== saved.finish) saved.notified = { ...(saved.notified || {}), dueTomorrow: null, overdue: null };
      const assigneeChanged = saved.assignee && saved.assignee !== prev?.assignee;
      if (assigneeChanged && saved.status !== 'done') {
        try {
          const client = saved.clientId ? await getDoc(owner, 'client', saved.clientId) : null;
          await notifyTask(owner, 'assigned', saved, client);
          saved.notified = { ...(saved.notified || {}), assigned: saved.assignee };
        } catch (e) {
          warnings.push(`Email to ${saved.assignee} not sent: ${e.message}`);
        }
      }
    }

    await putDoc(owner, kind, doc.id, saved);
    return NextResponse.json({ doc: saved, warnings });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(req) {
  const { error, owner } = await guard();
  if (error) return error;
  const u = new URL(req.url);
  const kind = u.searchParams.get('kind');
  const id = u.searchParams.get('id');
  if (!WRITABLE.includes(kind) || !id || kind === 'setting') return fail('Bad request', 400);
  await deleteDoc(owner, kind, id);
  return NextResponse.json({ ok: true });
}
