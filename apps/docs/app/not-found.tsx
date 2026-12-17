import type { Metadata } from 'next';
import Link from 'next/link';
import { HomeLayout } from '@/components/home-layout';
import { SiteFooter } from '@/components/site-footer';
import { asset } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Page not found',
  description: 'The requested Bloxwap Haptic page does not exist. Open the documentation or use one of the site indexes.',
  robots: { index: false },
  alternates: { canonical: null },
  openGraph: null,
  twitter: null,
};

export default function NotFound() {
  return <HomeLayout>
    <main id="main-content" tabIndex={-1} className="not-found">
      <p className="eyebrow">404 / No pulse</p>
      <h1>Page not found</h1>
      <p>The page you requested does not exist on this site. It may have moved, or the URL may be wrong.</p>
      <Link className="hig-button" data-intent="primary" href="/docs/">Open documentation <span aria-hidden="true">→</span></Link>
      <nav className="not-found-links" aria-label="Site indexes">
        <Link href="/">Home</Link>
        <Link href="/docs/">Documentation</Link>
        <a href={asset('/llms.txt')}>llms.txt</a>
        <a href={asset('/sitemap.xml')}>Sitemap</a>
      </nav>
    </main>
    <SiteFooter />
  </HomeLayout>;
}
