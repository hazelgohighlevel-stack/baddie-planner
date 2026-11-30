import { gmailSearch, gmailMeta } from './google';
import { listDocs, getDoc, putDoc, getSettings } from './db';

function addr(s) {
  const m = /<([^>]+)>/.exec(s);
  return (m ? m[1] : s).trim().toLowerCase();
}

// Pulls new emails from each client's chosen senders into the "To review" tray.
export async function syncGmail(owner) {
  const settings = await getSettings(owner);
  const clients = (await listDocs(owner, 'client')).filter((c) => !c.archived && c.senders?.length);
  const since = settings.lastSync ? new Date(settings.lastSync) : new Date(Date.now() - 7 * 864e5);
  const after = Math.floor((since.getTime() - 3600e3) / 1000); // 1h overlap, de-duped below
  let added = 0;

  for (const client of clients) {
    const senders = client.senders.map((s) => s.trim().toLowerCase()).filter(Boolean);
    if (!senders.length) continue;
    const q = `from:(${senders.join(' OR ')}) after:${after} -in:chats`;
    const msgs = await gmailSearch(owner, q, 50);
    for (const m of msgs) {
      if (await getDoc(owner, 'inbox', m.id)) continue;
      const meta = await gmailMeta(owner, m.id);
      const sender = addr(meta.from);
      const domainMatch = senders.some((s) => (s.startsWith('@') ? sender.endsWith(s) : sender === s));
      if (!domainMatch) continue;
      await putDoc(owner, 'inbox', m.id, { ...meta, clientId: client.id, status: 'pending' });
      added++;
    }
  }
  const now = new Date().toISOString();
  await putDoc(owner, 'setting', 'main', { ...settings, lastSync: now });
  return { added, lastSync: now };
}
