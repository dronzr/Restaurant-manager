import OwnerApp from '@/components/OwnerApp';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <OwnerApp slug={slug} />;
}
