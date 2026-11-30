import { currentUser } from '@/lib/session';
import Planner from './Planner';
import AuthForm from './AuthForm';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const user = await currentUser();
  if (user) return <Planner />;
  return <AuthForm />;
}
