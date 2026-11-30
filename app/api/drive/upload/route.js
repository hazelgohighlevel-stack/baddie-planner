import { NextResponse } from 'next/server';
import { guard, fail } from '@/lib/guard';
import { getDoc, putDoc } from '@/lib/db';
import { ensureClientFolder, rootFolder, startUpload } from '@/lib/google';

// Returns a one-time Google upload URL for the client's Drive folder.
export async function POST(req) {
  const { error } = await guard();
  if (error) return error;
  if (!process.env.GOOGLE_CLIENT_ID) return fail('Google Drive is not connected yet.', 400);
  try {
    const { clientId, name, mimeType, size } = await req.json();
    let parentId;
    if (clientId) {
      const client = await getDoc('client', clientId);
      if (!client) return fail('Client not found', 404);
      const withFolder = await ensureClientFolder(client);
      if (withFolder !== client) await putDoc('client', client.id, withFolder);
      parentId = withFolder.driveFolderId;
    } else {
      parentId = await rootFolder();
    }
    const uploadUrl = await startUpload({ name, mimeType, size, parentId });
    return NextResponse.json({ uploadUrl });
  } catch (e) {
    return fail(e);
  }
}
