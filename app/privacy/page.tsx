import type { Metadata } from 'next';
import { publicPageMetadata } from '@/lib/seo/site';
import { LegalDocumentPage } from '@/components/legal/legal-document-page';
import { PRIVACY } from '@/lib/legal/documents';

export const metadata: Metadata = publicPageMetadata({ path: '/privacy', title: PRIVACY.title });

export default function PrivacyPage() {
  return <LegalDocumentPage document={PRIVACY} />;
}
