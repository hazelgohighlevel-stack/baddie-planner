import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { getUserByEmail, putReset } from '@/lib/db';
import { sendSystemEmail, appUrl } from '@/lib/google';
import { shell, esc } from '@/lib/mailTemplate';

// Always answers the same way, so nobody can use it to check who has an account.
export async function POST(req) {
  const { email } = await req.json().catch(() => ({}));
  const ok = NextResponse.json({ ok: true });
  const user = email ? await getUserByEmail(String(email).trim()) : null;
  if (!user) return ok;
  const token = crypto.randomBytes(32).toString('base64url');
  const hash = crypto.createHash('sha256').update(token).digest('hex');
  await putReset(hash, { id: hash, userId: user.id, exp: Date.now() + 60 * 60e3 });
  const link = `${appUrl()}/reset?token=${token}`;
  try {
    await sendSystemEmail({
      to: user.email,
      subject: 'Reset your Baddie Planner password',
      html: shell(`<h2 style="margin:0 0 12px;font-size:22px">Reset your password</h2>
        <p>Hi ${esc(user.name)}, someone asked to reset the password for your Baddie Planner account. If it was you, click below. The link works for 1 hour.</p>
        <p style="margin:24px 0"><a href="${link}" style="background:#145CD6;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">Choose a new password</a></p>
        <p style="font-size:13px;color:#5b6475">If you didn't ask for this, you can ignore this email. Your password stays the same.</p>`),
    });
  } catch (e) {
    // Same answer either way so the form can't reveal who has an account; the failure shows in Vercel logs.
    console.error('reset email failed', e.message);
  }
  return ok;
}
