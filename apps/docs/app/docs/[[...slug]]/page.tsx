import type { Metadata } from 'next';
import { buildDocsMetadata, renderDocsPage } from '@/lib/docs-page';
import { source } from '@/lib/source';

export const dynamicParams = false;
export function generateStaticParams() {
  return source.generateParams().filter(params => !(params.slug?.length === 1 && params.slug[0] === 'examples'));
}
export async function generateMetadata({ params }: { params: Promise<{ slug?: string[] }> }): Promise<Metadata> {
  return buildDocsMetadata((await params).slug);
}
export default async function Page({ params }: { params: Promise<{ slug?: string[] }> }) {
  return renderDocsPage((await params).slug);
}
