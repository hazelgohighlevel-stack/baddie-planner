import { NextResponse } from 'next/server';
import { listDocs, getDoc, putDoc } from '@/lib/db';
import { syncGmail } from '@/lib/gmailSync';
import { notifyTask } from '@/lib/notify';

export const maxDuration = 60;

// Runs once a day (see vercel.json): pulls new client emails, then sends
// "due tomorrow" and "overdue" reminders, each at most once per task.
export async function GET(req) {
  if (req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const out = { synced: null, dueTomorrow: 0, overdue: 0, errors: [] };
  try { out.synced = await syncGmail(); } catch (e) { out.errors.push(`gmail: ${e.message}`); }

  const now = Date.now();
  const tz = process.env.APP_TZ || 'America/New_York';
  const day = (ms) => new Date(ms).toLocaleDateString('en-CA', { timeZone: tz });
  const tomorrow = day(now + 864e5);
  const tasks = await listDocs('task');
  for (const t of tasks) {
    if (!t.assignee || !t.finish || t.status === 'done' || t.archived) continue;
    const due = new Date(t.finish).getTime();
    const n = t.notified || {};
    let type = null;
    if (due < now && n.overdue !== t.finish) type = 'overdue';
    else if (due >= now && day(due) <= tomorrow && n.dueTomorrow !== t.finish) type = 'dueTomorrow';
    if (!type) continue;
    try {
      const client = t.clientId ? await getDoc('client', t.clientId) : null;
      await notifyTask(type, t, client);
      await putDoc('task', t.id, { ...t, notified: { ...n, [type]: t.finish } });
      out[type]++;
    } catch (e) {
      out.errors.push(`${t.title}: ${e.message}`);
    }
  }
  return NextResponse.json(out);
}
