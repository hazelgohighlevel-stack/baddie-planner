import { NextResponse } from 'next/server';
import { listDocs, getDoc, putDoc, listUsers } from '@/lib/db';
import { syncGmail } from '@/lib/gmailSync';
import { notifyTask } from '@/lib/notify';
import { isConnected } from '@/lib/google';

export const maxDuration = 300;

// Runs once a day (see vercel.json). For every user: pulls new client emails,
// then sends "due tomorrow" and "overdue" reminders, each at most once per task.
export async function GET(req) {
  if (!process.env.CRON_SECRET || req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const tz = process.env.APP_TZ || 'America/New_York';
  const day = (ms) => new Date(ms).toLocaleDateString('en-CA', { timeZone: tz });
  const out = { users: 0, synced: 0, dueTomorrow: 0, overdue: 0, errors: [] };

  for (const user of await listUsers()) {
    out.users++;
    const owner = user.id;
    if (await isConnected(owner)) {
      try { out.synced += (await syncGmail(owner)).added; } catch (e) { out.errors.push(`${owner} gmail: ${e.message}`); }
    }
    const now = Date.now();
    const tomorrow = day(now + 864e5);
    for (const t of await listDocs(owner, 'task')) {
      if (!t.assignee || !t.finish || t.status === 'done' || t.archived) continue;
      const due = new Date(t.finish).getTime();
      const n = t.notified || {};
      let type = null;
      if (due < now && n.overdue !== t.finish) type = 'overdue';
      else if (due >= now && day(due) <= tomorrow && n.dueTomorrow !== t.finish) type = 'dueTomorrow';
      if (!type) continue;
      try {
        const client = t.clientId ? await getDoc(owner, 'client', t.clientId) : null;
        await notifyTask(owner, type, t, client);
        await putDoc(owner, 'task', t.id, { ...t, notified: { ...n, [type]: t.finish } });
        out[type]++;
      } catch (e) {
        out.errors.push(`${owner} ${t.id}: ${e.message}`);
      }
    }
  }
  return NextResponse.json(out);
}
