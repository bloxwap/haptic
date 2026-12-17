import type { Metadata } from 'next';
import { DocsBody, DocsDescription, DocsPage, DocsTitle, EditOnGitHub } from 'fumadocs-ui/layouts/docs/page';
import { notFound } from 'next/navigation';
import { SiteFooter } from '@/components/site-footer';
import { source } from '@/lib/source';
import { getMDXComponents } from '@/mdx-components';
import { canonical, repository, siteName } from '@/lib/site';

export const dynamicParams = false;
export function generateStaticParams() { return source.generateParams(); }
export async function generateMetadata({ params }: { params: Promise<{ slug?: string[] }> }): Promise<Metadata> {
  const page = source.getPage((await params).slug);
  if (!page) return {};
  const title = `${page.data.title} · ${siteName}`;
  const description = page.data.description ?? '';
  const url = canonical(`${page.url}/`);
  return {
    title: page.data.title,
    description,
    alternates: { canonical: url },
    openGraph: {
      title,
      description,
      siteName,
      type: 'website',
      locale: 'en_US',
      url,
      images: [{ url: canonical('/icon.svg'), width: 100, height: 100, alt: siteName }],
    },
    twitter: {
      card: 'summary_large_image',
      site: '@bloxwap',
      title,
      description,
      images: [canonical('/icon.svg')],
    },
  };
}
export default async function Page({ params }: { params: Promise<{ slug?: string[] }> }) {
  const page = source.getPage((await params).slug);
  if (!page) notFound();
  const Content = page.data.body;
  return <DocsPage toc={page.data.toc} full={page.data.full} footer={{ className: 'page-nav', children: <SiteFooter /> }}>
    <DocsTitle id="main-content" tabIndex={-1}>{page.data.title}</DocsTitle>
    <DocsDescription>{page.data.description}</DocsDescription>
    <DocsBody><Content components={getMDXComponents()} /></DocsBody>
    <EditOnGitHub className="edit-on-github" href={`${repository}/edit/main/apps/docs/content/docs/${page.path}`} />
  </DocsPage>;
}
