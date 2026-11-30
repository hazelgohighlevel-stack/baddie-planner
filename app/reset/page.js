import AuthForm from '../AuthForm';

export const dynamic = 'force-dynamic';

export default async function ResetPage({ searchParams }) {
  const sp = await searchParams;
  return <AuthForm initialMode="reset" token={sp?.token || ''} />;
}
