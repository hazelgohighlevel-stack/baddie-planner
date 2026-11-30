import { currentUser } from '@/lib/session';
import Planner from './Planner';
import Crown from './Crown';

export const dynamic = 'force-dynamic';

export default async function Page({ searchParams }) {
  const user = await currentUser();
  const sp = await searchParams;
  if (user) return <Planner />;
  return (
    <main className="login">
      <div className="login-card">
        <Crown size={64} />
        <p className="eyebrow">YOUR GHL BADDIE</p>
        <h1>Baddie Planner</h1>
        <p className="muted">Every client, task, file and email in one place.</p>
        {sp?.error && <p className="error">{sp.error}</p>}
        <a className="btn primary big" href="/api/auth/login">Sign in with Google</a>
        <div className="sig"><span>YOUR GHL BADDIE / HAZEL CARANGUIAN</span></div>
      </div>
    </main>
  );
}
