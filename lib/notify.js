import { sendAsUser, appUrl } from './google';

function esc(s = '') {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function fmt(d) {
  if (!d) return 'not set';
  return new Date(d).toLocaleString('en-US', { timeZone: process.env.APP_TZ || 'America/New_York', dateStyle: 'medium', timeStyle: 'short' });
}

const HEAD = {
  assigned: (t) => `New task for you: ${t.title}`,
  dueTomorrow: (t) => `Due tomorrow: ${t.title}`,
  overdue: (t) => `Overdue: ${t.title}`,
};

const LEAD = {
  assigned: 'You are now responsible for this task.',
  dueTomorrow: 'Heads up, this task is due tomorrow.',
  overdue: 'This task is past its finish time and is not done yet.',
};

export async function notifyTask(owner, type, task, client) {
  if (!task.assignee) return false;
  const items = (task.checklist || []).map((c) => `<li>${c.done ? '&#9745;' : '&#9744;'} ${esc(c.text)}</li>`).join('');
  const html = `
  <div style="font-family:Arial,sans-serif;background:#FBF8F4;padding:24px;color:#102544">
    <div style="max-width:560px;margin:auto;background:#fff;border-radius:12px;padding:24px;border-top:4px solid #145CD6">
      <p style="margin:0 0 4px;font-size:12px;letter-spacing:.08em;color:#B68A42">BADDIE PLANNER · BUILT FOR VAs${client ? ` · ${esc(client.name).toUpperCase()}` : ''}</p>
      <h2 style="margin:0 0 12px;font-size:22px">${esc(task.title)}</h2>
      <p style="margin:0 0 16px">${LEAD[type]}</p>
      <table style="font-size:14px;margin-bottom:16px">
        <tr><td style="padding:2px 12px 2px 0;color:#5b6475">Start</td><td>${fmt(task.start)}</td></tr>
        <tr><td style="padding:2px 12px 2px 0;color:#5b6475">Finish</td><td>${fmt(task.finish)}</td></tr>
        ${task.labels?.length ? `<tr><td style="padding:2px 12px 2px 0;color:#5b6475">Labels</td><td>${task.labels.map(esc).join(', ')}</td></tr>` : ''}
      </table>
      ${task.notes ? `<p style="white-space:pre-wrap;background:#FBF8F4;padding:12px;border-radius:8px">${esc(task.notes)}</p>` : ''}
      ${items ? `<p style="margin:16px 0 4px;font-weight:bold">Checklist</p><ul style="list-style:none;padding:0;margin:0">${items}</ul>` : ''}
      <p style="margin-top:24px"><a href="${appUrl()}/?task=${encodeURIComponent(task.id)}" style="background:#145CD6;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">Open task</a></p>
    </div>
  </div>`;
  await sendAsUser(owner, { to: task.assignee, subject: HEAD[type](task), html });
  return true;
}
