// Storage: Postgres (Supabase) in production, a local JSON file when no database URL is set (dev only).
import fs from 'node:fs';
import postgres from 'postgres';

const rawUrl = process.env.POSTGRES_URL || process.env.DATABASE_URL || process.env.SUPABASE_DB_URL;
// Supabase adds extra query params (e.g. supa=base-pooler.x) that Postgres rejects; drop them.
const url = rawUrl ? rawUrl.split('?')[0] : null;
let sql = null;
let ready = null;

function client() {
  if (!sql) sql = postgres(url, { ssl: 'require', prepare: false, max: 3, idle_timeout: 20 });
  return sql;
}

async function ensure() {
  if (!ready) {
    const s = client();
    ready = s`create table if not exists planner_docs (
      kind text not null,
      id text not null,
      data jsonb not null,
      updated_at timestamptz not null default now(),
      primary key (kind, id)
    )`.then(() => true);
  }
  return ready;
}

// ---- local fallback ----
const FILE = '/tmp/baddie-planner-dev.json';
function readLocal() {
  try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return {}; }
}
function writeLocal(d) { fs.writeFileSync(FILE, JSON.stringify(d)); }

export const usingLocalStore = !url;

export async function listDocs(kind) {
  if (!url) {
    const d = readLocal();
    return Object.values(d[kind] || {});
  }
  await ensure();
  const rows = await client()`select data from planner_docs where kind = ${kind}`;
  return rows.map((r) => r.data);
}

export async function getDoc(kind, id) {
  if (!url) return (readLocal()[kind] || {})[id] || null;
  await ensure();
  const rows = await client()`select data from planner_docs where kind = ${kind} and id = ${id}`;
  return rows[0]?.data || null;
}

export async function putDoc(kind, id, data) {
  if (!url) {
    const d = readLocal();
    d[kind] = d[kind] || {};
    d[kind][id] = data;
    writeLocal(d);
    return data;
  }
  await ensure();
  await client()`insert into planner_docs (kind, id, data, updated_at)
    values (${kind}, ${id}, ${client().json(data)}, now())
    on conflict (kind, id) do update set data = excluded.data, updated_at = now()`;
  return data;
}

export async function deleteDoc(kind, id) {
  if (!url) {
    const d = readLocal();
    if (d[kind]) delete d[kind][id];
    writeLocal(d);
    return;
  }
  await ensure();
  await client()`delete from planner_docs where kind = ${kind} and id = ${id}`;
}

export const KINDS = ['client', 'project', 'task', 'inbox', 'setting'];

export async function getSettings() {
  return (
    (await getDoc('setting', 'main')) || {
      id: 'main',
      team: [],
      labels: [
        { name: 'Urgent', color: '#C2410C' },
        { name: 'Admin', color: '#145CD6' },
        { name: 'Content', color: '#B68A42' },
        { name: 'GHL build', color: '#102544' },
      ],
      lastSync: null,
    }
  );
}
