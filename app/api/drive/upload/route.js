import { NextResponse } from 'next/server';
import { guard, fail } from '@/lib/guard';
import { getDoc, putDoc } from '@/lib/db';
import { ensureClientFolder, rootFolder, startUpload, isConnected } from '@/lib/google';

// Returns a one-time Google upload URL for the client's Drive folder.
export async function POST(req) {
  const { error, owner } = await guard();
  if (error) return error;
  if (!(await isConnected(owner))) return fail('Connect your Google account in Settings to upload files to Drive.', 400);
  try {
    const { clientId, name, mimeType, size } = await req.json();
    let parentId;
    if (clientId) {
      const client = await getDoc(owner, 'client', clientId);
      if (!client) return fail('Client not found', 404);
      const withFolder = await ensureClientFolder(owner, client);
      if (withFolder !== client) await putDoc(owner, 'client', client.id, withFolder);
      parentId = withFolder.driveFolderId;
    } else {
      parentId = await rootFolder(owner);
    }
    return NextResponse.json({ uploadUrl: await startUpload(owner, { name, mimeType, size, parentId }) });
  } catch (e) {
    return fail(e);
  }
}
