import Link from 'next/link';
import { canUseSettings } from '@/lib/platform-access';

export default async function SettingsPage() {
  const allowed = await canUseSettings();
  return <section className="card knowledge-page">
    <h1>Settings</h1>
    {allowed ? <p>Administration and integration controls are available to organization administrators as they are connected.</p> : <>
      <p>Organization administrator access is required.</p>
      <Link href="/workspace" className="btn btn-outline">Go to My Workspace</Link>
    </>}
  </section>;
}
