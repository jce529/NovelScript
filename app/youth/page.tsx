import type { Metadata } from 'next';
import { LegalDocumentPage } from '@/components/legal/legal-document-page';
import { YOUTH } from '@/lib/legal/documents';

export const metadata: Metadata = { title: YOUTH.title };

export default function YouthPage() {
  return <LegalDocumentPage document={YOUTH} />;
}
