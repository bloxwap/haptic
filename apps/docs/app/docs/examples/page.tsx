import type { Metadata } from 'next';
import { ImperativeDemo } from '@/components/imperative-demo';
import { InteractionDemo } from '@/components/interaction-demo';
import { buildDocsMetadata, renderDocsPage } from '@/lib/docs-page';

export function generateMetadata(): Metadata {
  return buildDocsMetadata(['examples']);
}

export default function ExamplesPage() {
  return renderDocsPage(['examples'], { InteractionDemo, ImperativeDemo });
}
