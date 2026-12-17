import { SiteHeader } from '@/components/layout/site-header';
import { SettingsNav } from '@/components/settings/settings-nav';
import { getSettingsViewer } from '@/lib/settings/viewer';

/**
 * 32-02 (D-01·D-03·D-05·D-14): the one settings shell. Session -> active account check happens
 * here (and again, cached, in each page that loads data). The page heading `설정` is the only h1;
 * every screen starts at h2 cards.
 */
export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const { role } = await getSettingsViewer();

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <div className="mx-auto max-w-5xl px-4 pb-12 pt-4 md:px-6 md:pt-6">
        <h1 className="text-2xl font-semibold leading-tight">설정</h1>
        <div className="mt-2 md:mt-6 md:flex md:items-start md:gap-8">
          <SettingsNav role={role} />
          <main data-settings-main className="mt-4 flex min-w-0 flex-1 flex-col gap-4 md:mt-0 md:max-w-[672px] md:gap-6">
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
