// Storage: Postgres (Supabase) in production, a local JSON file when no database URL is set (dev only).
// Every record belongs to an owner (a user id). Accounts live under the reserved owner "_users".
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
    ready = client()`create table if not exists bp_docs (
      owner text not null,
      kind text not null,
      id text not null,
      data jsonb not null,
      updated_at timestamptz not null default now(),
      primary key (owner, kind, id)
    )`
      .then(() => true)
      .catch((e) => {
        ready = null;
        throw e;
      });
  }
  return ready;
}

// ---- local fallback (dev only) ----
const FILE = '/tmp/baddie-planner-dev.json';
const readLocal = () => {
  try {
    return JSON.parse(fs.readFileSync(FILE, 'utf8'));
  } catch {
    return {};
  }
};
const writeLocal = (d) => fs.writeFileSync(FILE, JSON.stringify(d));
const lk = (owner, kind) => `${owner}|${kind}`;

export const usingLocalStore = !url;

export async function listDocs(owner, kind) {
  if (!url) return Object.values(readLocal()[lk(owner, kind)] || {});
  await ensure();
  const rows = await client()`select data from bp_docs where owner = ${owner} and kind = ${kind}`;
  return rows.map((r) => r.data);
}

export async function getDoc(owner, kind, id) {
  if (!url) return (readLocal()[lk(owner, kind)] || {})[id] || null;
  await ensure();
  const rows = await client()`select data from bp_docs where owner = ${owner} and kind = ${kind} and id = ${id}`;
  return rows[0]?.data || null;
}

export async function putDoc(owner, kind, id, data) {
  if (!url) {
    const d = readLocal();
    d[lk(owner, kind)] = { ...(d[lk(owner, kind)] || {}), [id]: data };
    writeLocal(d);
    return data;
  }
  await ensure();
  await client()`insert into bp_docs (owner, kind, id, data, updated_at)
    values (${owner}, ${kind}, ${id}, ${client().json(data)}, now())
    on conflict (owner, kind, id) do update set data = excluded.data, updated_at = now()`;
  return data;
}

export async function deleteDoc(owner, kind, id) {
  if (!url) {
    const d = readLocal();
    if (d[lk(owner, kind)]) delete d[lk(owner, kind)][id];
    writeLocal(d);
    return;
  }
  await ensure();
  await client()`delete from bp_docs where owner = ${owner} and kind = ${kind} and id = ${id}`;
}

export const DEFAULT_LABELS = [
  { name: 'Urgent', color: '#C2410C' },
  { name: 'Admin', color: '#145CD6' },
  { name: 'Content', color: '#B68A42' },
  { name: 'Client call', color: '#102544' },
];

export async function getSettings(owner) {
  return (await getDoc(owner, 'setting', 'main')) || { id: 'main', team: [], labels: DEFAULT_LABELS, lastSync: null };
}

// ---- accounts ----
const USERS = '_users';
export const getUserById = (id) => getDoc(USERS, 'user', id);
export async function getUserByEmail(email) {
  const idx = await getDoc(USERS, 'email', String(email).toLowerCase());
  return idx ? getUserById(idx.userId) : null;
}
export async function saveUser(user) {
  await putDoc(USERS, 'user', user.id, user);
  await putDoc(USERS, 'email', user.email, { id: user.email, userId: user.id });
  return user;
}
export const listUsers = () => listDocs(USERS, 'user');
export const putReset = (hash, data) => putDoc(USERS, 'reset', hash, data);
export const getReset = (hash) => getDoc(USERS, 'reset', hash);
export const dropReset = (hash) => deleteDoc(USERS, 'reset', hash);
