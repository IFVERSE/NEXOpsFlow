import { notFound } from 'next/navigation';
import { Application } from '../../platform/application';
import { modules } from '../../platform/catalog';

export const dynamicParams = false;
export function generateStaticParams() {
  return modules.filter(([id]) => id !== 'overview').map(([id]) => ({ module: id }));
}
type Props = { params: Promise<{ module: string }> };
export async function generateMetadata({ params }: Props) {
  const { module } = await params;
  return { title: modules.find(([id]) => id === module)?.[1] };
}
export default async function ModulePage({ params }: Props) {
  const { module } = await params;
  const active = modules.find(([id]) => id === module)?.[0];
  if (!active || active === 'overview') notFound();
  return <Application active={active} />;
}
