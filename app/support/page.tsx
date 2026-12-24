import type { Metadata } from 'next';
import { SiteHeader } from '@/components/layout/site-header';
import { SupportContent } from '@/components/legal/support-content';

export const metadata: Metadata = { title: '고객센터' };

export default function SupportPage() {
  return (
    <>
      <SiteHeader />
      <SupportContent />
    </>
  );
}
