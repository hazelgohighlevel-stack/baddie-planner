// Thin wrappers over the Google OAuth, Gmail and Drive REST APIs.
// Each user connects their own Google account; tokens are stored under that user.
import { getDoc, putDoc, getUserByEmail } from './db';

export const SCOPES = [
  'openid',
  'email',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/drive.file',
];

export const googleConfigured = () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

export function appUrl() {
  return (process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, '');
}

export function authUrl(state, loginHint) {
  const p = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID,
    redirect_uri: `${appUrl()}/api/auth/callback`,
    response_type: 'code',
    scope: SCOPES.join(' '),
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    state,
  });
  if (loginHint) p.set('login_hint', loginHint);
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}

export async function exchangeCode(code) {
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      redirect_uri: `${appUrl()}/api/auth/callback`,
      grant_type: 'authorization_code',
    }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error_description || j.error || 'Google connection failed');
  return j;
}

export function emailFromIdToken(idToken) {
  const payload = JSON.parse(Buffer.from(idToken.split('.')[1], 'base64url').toString());
  return (payload.email || '').toLowerCase();
}

const cache = new Map(); // owner -> { token, exp }

export async function accessToken(owner) {
  const c = cache.get(owner);
  if (c && c.exp > Date.now() + 60_000) return c.token;
  const auth = await getDoc(owner, 'setting', 'google');
  if (!auth?.refresh_token) throw new Error('Connect your Google account in Settings first.');
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      refresh_token: auth.refresh_token,
      grant_type: 'refresh_token',
    }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`Google disconnected (${j.error}). Reconnect it in Settings.`);
  cache.set(owner, { token: j.access_token, exp: Date.now() + j.expires_in * 1000 });
  return j.access_token;
}

export async function isConnected(owner) {
  return !!(await getDoc(owner, 'setting', 'google'))?.refresh_token;
}

async function g(owner, url, opts = {}) {
  const token = await accessToken(owner);
  const r = await fetch(url, { ...opts, headers: { authorization: `Bearer ${token}`, ...(opts.headers || {}) } });
  const text = await r.text();
  const body = text ? JSON.parse(text) : {};
  if (!r.ok) throw new Error(body.error?.message || `Google API error ${r.status}`);
  return body;
}

// ---------- Gmail ----------
export async function gmailSearch(owner, q, max = 50) {
  const p = new URLSearchParams({ q, maxResults: String(max) });
  const j = await g(owner, `https://gmail.googleapis.com/gmail/v1/users/me/messages?${p}`);
  return j.messages || [];
}

export async function gmailMeta(owner, id) {
  const p = new URLSearchParams({ format: 'metadata' });
  ['From', 'Subject', 'Date'].forEach((h) => p.append('metadataHeaders', h));
  const m = await g(owner, `https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?${p}`);
  const h = Object.fromEntries((m.payload?.headers || []).map((x) => [x.name.toLowerCase(), x.value]));
  return {
    id: m.id,
    threadId: m.threadId,
    from: h.from || '',
    subject: h.subject || '(no subject)',
    date: m.internalDate ? new Date(Number(m.internalDate)).toISOString() : h.date,
    snippet: decodeEntities(m.snippet || ''),
  };
}

function decodeEntities(s) {
  return s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
}

function encodeHeader(s) {
  return /^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s).toString('base64')}?=`;
}

export async function sendEmail(owner, { to, subject, html }) {
  const raw = [
    `To: ${to}`,
    `Subject: ${encodeHeader(subject)}`,
    'MIME-Version: 1.0',
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(html).toString('base64'),
  ].join('\r\n');
  return g(owner, 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ raw: Buffer.from(raw).toString('base64url') }),
  });
}

// System emails (password resets, and notifications for users without Google connected)
// go out through the admin's connected Gmail. ADMIN_EMAIL is the admin's planner login email.
export async function sendSystemEmail(msg) {
  const admin = process.env.ADMIN_EMAIL ? await getUserByEmail(process.env.ADMIN_EMAIL.trim()) : null;
  if (!admin || !(await isConnected(admin.id))) throw new Error('System email is not set up yet.');
  return sendEmail(admin.id, msg);
}

// Uses the user's own Gmail when connected, otherwise the system sender.
export async function sendAsUser(owner, msg) {
  if (await isConnected(owner)) return sendEmail(owner, msg);
  return sendSystemEmail(msg);
}

// ---------- Drive ----------
const FOLDER = 'application/vnd.google-apps.folder';

export async function createFolder(owner, name, parentId) {
  return g(owner, 'https://www.googleapis.com/drive/v3/files?fields=id,name,webViewLink', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name, mimeType: FOLDER, ...(parentId ? { parents: [parentId] } : {}) }),
  });
}

export async function rootFolder(owner) {
  const s = (await getDoc(owner, 'setting', 'drive')) || {};
  if (s.rootId) return s.rootId;
  const f = await createFolder(owner, 'Baddie Planner');
  await putDoc(owner, 'setting', 'drive', { id: 'drive', rootId: f.id, rootUrl: f.webViewLink });
  return f.id;
}

export async function ensureClientFolder(owner, client) {
  if (client.driveFolderId) return client;
  const parent = await rootFolder(owner);
  const f = await createFolder(owner, client.name || 'Client', parent);
  return { ...client, driveFolderId: f.id, driveFolderUrl: f.webViewLink };
}

// Starts a resumable upload. The browser then PUTs the file bytes straight to Google,
// so big files never pass through Vercel's 4.5 MB request limit.
export async function startUpload(owner, { name, mimeType, size, parentId }) {
  const token = await accessToken(owner);
  const r = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,webViewLink', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json; charset=UTF-8',
      'x-upload-content-type': mimeType || 'application/octet-stream',
      ...(size ? { 'x-upload-content-length': String(size) } : {}),
      origin: appUrl(),
    },
    body: JSON.stringify({ name, parents: [parentId] }),
  });
  if (!r.ok) throw new Error(`Drive upload could not start (${r.status})`);
  return r.headers.get('location');
}
