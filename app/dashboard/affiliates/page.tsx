import AffiliateDashboardClient from './AffiliateDashboardClient';
import { getAuth0Client } from '@/lib/auth0';

export default async function AffiliateDashboardPage() {
	const session = await getAuth0Client()?.getSession();
	const email = typeof session?.user?.email === 'string' ? session.user.email : 'Owner account';
	return <AffiliateDashboardClient email={email} />;
}
