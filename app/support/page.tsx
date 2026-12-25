import type { Metadata } from 'next';
import { publicPageMetadata } from '@/lib/seo/site';
import { SiteHeader } from '@/components/layout/site-header';
import { SupportContent } from '@/components/legal/support-content';

export const metadata: Metadata = publicPageMetadata({ path: '/support', title: '고객센터' });

export default function SupportPage() {
  return (
    <>
      <SiteHeader />
      <SupportContent />
    </>
  );
}
