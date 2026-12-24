import type { Metadata } from 'next';
import type { MDXComponents } from 'mdx/types';
import { DocsBody, DocsDescription, DocsPage, DocsTitle, EditOnGitHub } from 'fumadocs-ui/layouts/docs/page';
import { notFound } from 'next/navigation';
import { SiteFooter } from '@/components/site-footer';
import { source } from '@/lib/source';
import { getMDXComponents } from '@/mdx-components';
import { canonical, repository, siteName } from '@/lib/site';

export function buildDocsMetadata(slug?: string[]): Metadata {
  const page = source.getPage(slug);
  if (!page) return {};
  const title = `${page.data.title} · ${siteName}`;
  const description = page.data.description ?? '';
  const url = canonical(`${page.url}/`);
  const iconUrl = canonical('/logos/bloxwap-icon-green.svg');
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
      images: [{ url: iconUrl, width: 100, height: 100, alt: siteName }],
    },
    twitter: {
      card: 'summary_large_image',
      site: '@bloxwap',
      title,
      description,
      images: [iconUrl],
    },
  };
}

export function renderDocsPage(slug?: string[], components?: MDXComponents) {
  const page = source.getPage(slug);
  if (!page) notFound();
  const Content = page.data.body;
  return <DocsPage toc={page.data.toc} full={page.data.full} footer={{ className: 'page-nav', children: <SiteFooter /> }}>
    <DocsTitle id="main-content" tabIndex={-1}>{page.data.title}</DocsTitle>
    <DocsDescription>{page.data.description}</DocsDescription>
    <DocsBody><Content components={getMDXComponents(components)} /></DocsBody>
    <EditOnGitHub className="edit-on-github" href={`${repository}/edit/main/apps/docs/content/docs/${page.path}`} />
  </DocsPage>;
}
