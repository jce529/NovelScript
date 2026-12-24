import type { Metadata } from 'next';
import { LegalDocumentPage } from '@/components/legal/legal-document-page';
import { TERMS } from '@/lib/legal/documents';

export const metadata: Metadata = { title: TERMS.title };

export default function TermsPage() {
  return <LegalDocumentPage document={TERMS} />;
}
