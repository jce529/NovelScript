import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { seedTemplateFiles } from '@/lib/kb/templates';
import { checkWriteAccess } from '@/lib/auth/write-access';
import { SiteHeader } from '@/components/layout/site-header';
import { countPendingProposalsTotal } from '@/lib/proposals/queries';
import { HeaderReviewLink } from '@/components/proposals/header-review-link';

export default async function StudioLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .maybeSingle();

  if (profile?.role !== 'writer') redirect('/write/start');

  // D-07: first-visit template seeding is a write. A suspended writer must still be able to open
  // the studio read-only, so seeding is skipped (not failed) when write access is refused.
  const access = await checkWriteAccess(supabase, user.id);
  if (access.ok) {
    const { data: templateRootId } = await supabase.rpc('ensure_account_template_root', {
      p_owner_id: user.id,
    });
    if (templateRootId) {
      await seedTemplateFiles(supabase, {
        ownerId: user.id,
        workId: null,
        scope: 'account_template',
        templateRootId,
      });
    }
  }

  // Owner-scoped; a failed count resolves to null (link stays, number omitted), never throws.
  const pendingTotal = await countPendingProposalsTotal(supabase, user.id);

  return (
    // dvh, not 100vh: on phones 100vh ignores the visible browser bars, so the page would scroll past
    // the fixed-height studio shell and leave a blank strip under its bottom tabs (16 BUG-04).
    <div className="min-h-dvh bg-background">
      <SiteHeader reviewEntry={<HeaderReviewLink count={pendingTotal} />} />
      {children}
    </div>
  );
}
