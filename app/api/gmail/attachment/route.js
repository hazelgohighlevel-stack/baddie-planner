import { NextResponse } from 'next/server';
import { guard, fail } from '@/lib/guard';
import { getDoc, putDoc } from '@/lib/db';
import { gmailAttachment, ensureClientFolder, rootFolder, uploadBuffer, isConnected } from '@/lib/google';

export const maxDuration = 60;
const ok = (s) => typeof s === 'string' && /^[\w-]+$/.test(s);

// View or download an email attachment.
export async function GET(req) {
  const { error, owner } = await guard();
  if (error) return error;
  const q = new URL(req.url).searchParams;
  const msg = q.get('msg');
  const att = q.get('att');
  if (!ok(msg) || !ok(att)) return fail('Bad request', 400);
  try {
    const data = await gmailAttachment(owner, msg, att);
    const name = (q.get('name') || 'attachment').replace(/["\r\n]/g, '');
    const type = q.get('type') || 'application/octet-stream';
    // Only let the browser open types that can't run scripts; everything else downloads.
    const safe = /^(image\/(png|jpe?g|gif|webp)|application\/pdf|text\/plain)$/i.test(type);
    return new NextResponse(data, {
      headers: {
        'content-type': safe ? type : 'application/octet-stream',
        'content-disposition': `${safe && q.get('dl') !== '1' ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(name)}`,
        'x-content-type-options': 'nosniff',
        'content-security-policy': "sandbox; default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'",
        'cache-control': 'private, max-age=300',
      },
    });
  } catch (e) {
    return fail(e);
  }
}

// Save an email attachment into the client's Google Drive folder.
export async function POST(req) {
  const { error, owner } = await guard();
  if (error) return error;
  if (!(await isConnected(owner))) return fail('Connect your Google account in Settings first.', 400);
  try {
    const { msg, att, name, mimeType, clientId } = await req.json();
    if (!ok(msg) || !ok(att)) return fail('Bad request', 400);
    let parentId;
    if (clientId) {
      const client = await getDoc(owner, 'client', clientId);
      if (!client) return fail('Client not found', 404);
      const withFolder = await ensureClientFolder(owner, client);
      if (withFolder !== client) await putDoc(owner, 'client', client.id, withFolder);
      parentId = withFolder.driveFolderId;
    } else parentId = await rootFolder(owner);
    const data = await gmailAttachment(owner, msg, att);
    const f = await uploadBuffer(owner, { name: name || 'attachment', mimeType, parentId, data });
    return NextResponse.json({ id: f.id, name: f.name, url: f.webViewLink || `https://drive.google.com/file/d/${f.id}/view` });
  } catch (e) {
    return fail(e);
  }
}
