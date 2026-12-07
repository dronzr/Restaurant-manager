import StaffApp from '@/components/StaffApp';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <StaffApp slug={slug} />;
}
