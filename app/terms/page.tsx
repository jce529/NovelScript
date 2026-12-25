import type { Metadata } from 'next';
import { publicPageMetadata } from '@/lib/seo/site';
import { LegalDocumentPage } from '@/components/legal/legal-document-page';
import { TERMS } from '@/lib/legal/documents';

export const metadata: Metadata = publicPageMetadata({ path: '/terms', title: TERMS.title });

export default function TermsPage() {
  return <LegalDocumentPage document={TERMS} />;
}
