import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/session';
import { googleConfigured } from '@/lib/google';
import Legal from '../Legal';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Connect Google · Baddie Planner' };

// A friendly step-by-step page shown before Google's own screens, so VAs know what to expect.
export default async function Connect() {
  const user = await currentUser();
  if (!user) redirect('/');
  return (
    <Legal title="Connect your Gmail and Drive" updated={false}>
      <p>This takes about 30 seconds. It lets the planner turn your clients' emails into tasks, save task files to Google Drive, and send reminders from your Gmail.</p>
      <ol className="steps">
        <li><strong>Pick your Google account.</strong> Use the inbox your clients email.</li>
        <li><strong>If Google says "Google hasn't verified this app"</strong>, click <em>Advanced</em>, then <em>Go to Baddie Planner (unsafe)</em>. That message appears because the planner is new and still in Google's review; it's safe to continue.</li>
        <li><strong>Tick every box</strong> (Gmail and Drive) and click <em>Continue</em>. If a box is left unticked, that feature won't work.</li>
      </ol>
      <p className="muted small">The planner only reads emails from the client addresses you list, and only sees Drive files it creates. You can disconnect any time in Settings. <a href="/privacy">Privacy policy</a></p>
      {googleConfigured() ? (
        <a className="btn primary big" href="/api/google/connect">Continue to Google</a>
      ) : (
        <p className="error">Google connection isn't available yet. Please check back soon.</p>
      )}
      <p><a className="link" href="/">Not now, back to my planner</a></p>
    </Legal>
  );
}
