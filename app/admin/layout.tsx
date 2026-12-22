import { requireAdminPage } from '@/lib/admin/auth';
import { SiteHeader } from '@/components/layout/site-header';
import { AdminNav } from '@/components/admin/admin-nav';

/**
 * Admin shell. Non-administrators get the standard 404 (D-03). This check is only the
 * first gate: every page loader and every Server Action re-authorizes on its own.
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdminPage();

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-[1280px] flex-1 flex-col px-4 py-6 lg:px-6">
        <AdminNav />
        {children}
      </main>
    </div>
  );
}
