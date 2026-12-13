import { SiteHeader } from '@/components/layout/site-header';

/**
 * The header lives in the segment layout (not in page/loading) so it stays mounted — and the
 * header search keeps working — while the page loads or error.tsx is shown.
 */
export default function SearchLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SiteHeader />
      {children}
    </>
  );
}
