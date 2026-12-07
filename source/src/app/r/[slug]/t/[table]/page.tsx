import GuestApp from '@/components/GuestApp';

export const dynamic = 'force-dynamic';

export default async function TablePage({ params, searchParams }: { params: Promise<{ slug: string; table: string }>; searchParams: Promise<{ k?: string }> }) {
  const { slug, table } = await params;
  const { k } = await searchParams;
  return <GuestApp slug={slug} table={Number(table) || 0} k={k || ''} />;
}
