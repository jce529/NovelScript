import type { Metadata } from 'next';
import { publicPageMetadata } from '@/lib/seo/site';
import { LegalDocumentPage } from '@/components/legal/legal-document-page';
import { YOUTH } from '@/lib/legal/documents';

export const metadata: Metadata = publicPageMetadata({ path: '/youth', title: YOUTH.title });

export default function YouthPage() {
  return <LegalDocumentPage document={YOUTH} />;
}
