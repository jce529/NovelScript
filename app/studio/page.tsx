import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { listWorks } from '@/lib/works/actions';
import { countPendingProposalsByWork } from '@/lib/proposals/queries';
import { PendingProposalBadge } from '@/components/proposals/pending-badges';
import { StudioDashboardLink } from '@/components/studio/dashboard-entry-link';

export default async function WorkListPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const works = user ? await listWorks(supabase, { ownerId: user.id }) : [];
  // One owner-scoped query for every card; a failed count degrades to 0 (no badge).
  const pending = user
    ? await countPendingProposalsByWork(supabase, user.id, works.map((w) => w.id))
    : {};

  return (
    <main className="mx-auto max-w-3xl p-8">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <h1 className="text-xl font-semibold whitespace-nowrap">작품 목록</h1>
        <div className="flex items-center gap-2 whitespace-nowrap">
          <Link href="/studio/trash" className="inline-flex min-h-11 items-center rounded-md px-2 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
            휴지통
          </Link>
          <StudioDashboardLink />
          <Link href="/studio/works/new" className="bg-primary text-primary-foreground rounded px-4 py-2">
            새 작품 만들기
          </Link>
        </div>
      </div>
      {works.length === 0 ? (
        <div className="flex flex-col items-center gap-4 py-16 text-center">
          <h2 className="text-2xl font-semibold">아직 만든 작품이 없어요</h2>
          <p className="text-muted-foreground">새 작품을 만들고 집필을 시작해보세요.</p>
          <Link href="/studio/works/new" className="bg-primary text-primary-foreground rounded px-4 py-2">
            새 작품 만들기
          </Link>
        </div>
      ) : (
        <ul className="grid gap-4">
          {works.map((work) => (
            <li key={work.id} className="rounded border p-4 bg-secondary">
              <Link href={`/studio/${work.id}`} className="font-medium">{work.title}</Link>
              <p className="text-sm text-muted-foreground">{work.synopsis || ''}</p>
              <PendingProposalBadge workId={work.id} workTitle={work.title} count={pending[work.id] ?? 0} />
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
