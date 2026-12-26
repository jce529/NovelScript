import type { Metadata } from 'next';
import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, EyeOff, Search } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { getPublicWork, getPublicWorkAuthor } from '@/lib/works/actions';
import { listPublicChapters, type PublicChapterListItem } from '@/lib/chapters/actions';
import { getSubscriptionState } from '@/lib/reader/subscriptions';
import { getBookmarkState } from '@/lib/reader/bookmarks';
import { getReadingProgress } from '@/lib/reader/progress';
import { getLikeState, getLikeCount } from '@/lib/reader/likes';
import { WorkHeaderActions } from '@/components/reader/work-header-actions';
import { LikeButton } from '@/components/reader/like-button';
import { ReportDialog } from '@/components/reader/report-dialog';
import { submitReportAction } from '@/app/works/[workId]/actions';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { WorkCover } from '@/components/works/work-cover';
import { ageRatingLabel } from '@/lib/works/age-rating';
import { SiteHeader } from '@/components/layout/site-header';
import { WorkChapterList } from '@/components/reader/work-chapter-list';
import { FirstChapterPreview } from '@/components/reader/first-chapter-preview';
import { getFirstChapterPreview } from '@/lib/reader/first-chapter-preview';
import { getWorkReadingStats, getWorkViewCount, resolveResumeChapter } from '@/lib/reader/work-detail';
import { BLINDED_VIEWER_TITLE, BLINDED_WORK_NOTE } from '@/lib/moderation/user-actions';
import { listRetainedChapters, RETAINED_WORK_NOTE, RETAINED_WORK_TITLE } from '@/lib/reader/retained-chapters';
import { isUuid } from '@/lib/uuid';
import { createPublicClient } from '@/lib/seo/public-client';
import { buildWorkMetadata } from '@/lib/seo/work-metadata';
import { WorldTreeTab } from '@/components/world-tree/world-tree-tab';

export async function generateMetadata({ params }: { params: Promise<{ workId: string }> }): Promise<Metadata> {
  return buildWorkMetadata(createPublicClient(), (await params).workId);
}

/** Title and owned chapters only: synopsis, stats and reader actions went private with the work. */
function RetainedWorkView({ workId, title, chapters }: { workId: string; title: string; chapters: PublicChapterListItem[] }) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-4 py-6" data-slot="retained-work">
        <div className="flex h-11 items-center">
          <Link href="/library/owned" aria-label="소장함으로 가기" className="inline-flex size-8 items-center justify-center rounded-lg hover:bg-muted">
            <ArrowLeft className="size-4" />
          </Link>
        </div>
        <h1 className="text-xl font-semibold">{title}</h1>
        <div role="status" className="flex flex-col gap-1 rounded-xl border border-border bg-card p-4">
          <p className="text-sm font-semibold">{RETAINED_WORK_TITLE}</p>
          <p className="text-sm text-muted-foreground">{RETAINED_WORK_NOTE}</p>
        </div>
        <WorkChapterList workId={workId} chapters={chapters} />
      </main>
    </>
  );
}

export default async function WorkDetailPage({ params }: { params: Promise<{ workId: string }> }) {
  const { workId } = await params;
  if (!isUuid(workId)) notFound();
  const supabase = await createClient();
  const [{ data: { user } }, work] = await Promise.all([
    supabase.auth.getUser(),
    getPublicWork(supabase, { workId }),
  ]);
  if (!work) {
    // 06 BUG-02: the work is no longer public, but this reader still owns chapters of it.
    const owned = user ? await listPublicChapters(supabase, { workId }) : [];
    const [first] = owned.length > 0 ? await listRetainedChapters(supabase, { workId }) : [];
    if (!first) notFound();
    return <RetainedWorkView workId={workId} title={first.workTitle} chapters={owned} />;
  }

  // D-12/D-13: a work-wide blind shows a direct-entry notice with no synopsis, TOC or reader actions.
  if (work.blinded) {
    return (
      <>
        <SiteHeader />
        <main className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-6">
          <div className="flex h-11 items-center">
            <Link href="/" aria-label="뒤로가기" className="inline-flex size-8 items-center justify-center rounded-lg hover:bg-muted">
              <ArrowLeft className="size-4" />
            </Link>
          </div>
          <h1 className="text-xl font-semibold">{work.title}</h1>
          <div role="status" className="flex flex-col items-center gap-2 py-16 text-center">
            <EyeOff className="size-6 text-muted-foreground" aria-hidden />
            <h3 className="text-xl font-semibold">{BLINDED_VIEWER_TITLE}</h3>
            {work.blindReason && <p className="text-muted-foreground">{work.blindReason}</p>}
            <p className="text-sm text-muted-foreground">{BLINDED_WORK_NOTE}</p>
          </div>
        </main>
      </>
    );
  }


  const [subscribed, bookmarked, chapters, progress, liked, likeCount, viewCount, stats, preview] = await Promise.all([
    user ? getSubscriptionState(supabase, { workId, userId: user.id }) : Promise.resolve(false),
    user ? getBookmarkState(supabase, { workId, userId: user.id }) : Promise.resolve(false),
    listPublicChapters(supabase, { workId }),
    user ? getReadingProgress(supabase, { workId, userId: user.id }) : Promise.resolve(null),
    user ? getLikeState(supabase, { workId, userId: user.id }) : Promise.resolve(false),
    getLikeCount(supabase, { workId }),
    getWorkViewCount(supabase, { workId }),
    getWorkReadingStats(supabase, { workId }),
    getFirstChapterPreview(supabase, workId),
  ]);
  const resume = resolveResumeChapter(chapters, progress);
  const author = await getPublicWorkAuthor(supabase, work);
  const ageRating = ageRatingLabel(work.ageRating);

  return (
    <>
      {/* Desktop keeps the global header; mobile uses the compact action row below. */}
      <div className="hidden md:block"><SiteHeader /></div>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-4 py-6">
        {/* Fixed top area: report lives here once, outside the tabs, so it stays on every tab. */}
        <div className="flex h-11 items-center justify-between">
          <Link href="/" aria-label="뒤로가기" className="inline-flex size-8 items-center justify-center rounded-lg hover:bg-muted">
            <ArrowLeft className="size-4" />
          </Link>
          <div className="flex items-center gap-1">
            <div role="group" aria-label="신고" className="flex items-center">
              <ReportDialog workId={workId} chapterId={null} loggedIn={Boolean(user)} onSubmit={submitReportAction} />
              <span className="hidden text-xs text-muted-foreground md:inline">불일치·표절 신고</span>
            </div>
            <WorkHeaderActions workId={workId} initialSubscribed={subscribed} initialBookmarked={bookmarked} loggedIn={Boolean(user)} />
            <Link href="/search" aria-label="검색" className="inline-flex size-11 items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:hidden">
              <Search className="size-4" aria-hidden />
            </Link>
          </div>
        </div>

        <div className="flex items-start gap-4 md:gap-8">
        <WorkCover title={work.title} coverImageUrl={work.coverImageUrl} genre={work.genre} authorName={author.penName} priority
          className="w-[120px] shrink-0 rounded-lg md:w-[220px]" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h1 className="text-xl font-semibold [overflow-wrap:anywhere] md:text-[28px] md:leading-[1.35]">{work.title}</h1>
          {author.penName && (author.authorId ? (
            <Link href={`/author/${author.authorId}`} aria-label={`${author.penName} 작가 페이지`}
              className="inline-flex min-h-11 w-fit items-center text-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
              {author.penName}
            </Link>
          ) : <span className="text-sm">{author.penName}</span>)}
          {(work.genre || ageRating) && (
            <div className="flex flex-wrap gap-1.5 pb-1">
              {[work.genre, ageRating].map((label) => label && (
                <span key={label} className="inline-flex min-h-[26px] items-center rounded-full bg-muted px-2.5 text-[13px] font-semibold">{label}</span>
              ))}
            </div>
          )}
          <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <div className="flex gap-1"><dt>조회</dt><dd>{viewCount.toLocaleString('ko-KR')}</dd></div>
            <div className="flex gap-1"><dt>좋아요</dt><dd>{likeCount.toLocaleString('ko-KR')}</dd></div>
            <div>{stats.continuationRate === null ? '연독률 집계 중' : `연독률 ${stats.continuationRate}%`}</div>
            <div>{stats.completionRate === null ? '완독률 집계 중' : `완독률 ${stats.completionRate}%`}</div>
          </dl>
        </div>
        </div>

        <Tabs defaultValue="intro" className="flex-1">
          <TabsList>
            <TabsTrigger value="intro">소개</TabsTrigger>
            <TabsTrigger value="chapters">회차</TabsTrigger>
            <TabsTrigger value="lore">세계관</TabsTrigger>
          </TabsList>

          <TabsContent value="intro" className="flex flex-col gap-4 pt-4">
            <p className="text-sm text-foreground">{work.synopsis || <span className="text-muted-foreground">아직 작품 소개가 없어요.</span>}</p>
            <div className="flex items-center gap-2">
              <LikeButton workId={workId} initialLiked={liked} initialCount={likeCount} loggedIn={Boolean(user)} />
            </div>
            {preview && <FirstChapterPreview workId={workId} preview={preview} />}
            {ageRating && (
              <section aria-labelledby="work-info-heading" className="flex flex-col gap-3 border-t border-border pt-4">
                <h2 id="work-info-heading" className="text-base font-semibold">작품 정보</h2>
                <dl className="grid grid-cols-[88px_1fr] gap-3 text-sm leading-[1.6]">
                  <dt className="text-muted-foreground">연령 등급</dt>
                  <dd>{ageRating}</dd>
                </dl>
              </section>
            )}
          </TabsContent>

          <TabsContent value="chapters" className="flex flex-col gap-4 pt-4">
            <a
              href={resume ? `/works/${workId}/chapters/${resume.chapterId}` : undefined}
              className={`inline-flex h-9 items-center justify-center rounded-lg px-4 text-sm font-medium ${resume ? 'bg-primary text-primary-foreground' : 'pointer-events-none bg-muted text-muted-foreground'}`}
            >
              {resume?.resumed ? `이어보기 · ${resume.orderIndex + 1}화부터` : '읽기 시작'}
            </a>
            <WorkChapterList workId={workId} chapters={chapters} />
          </TabsContent>

          {/* Phase 18 (18-11) fills the lore slot with the reader world tree; keep the value stable. */}
          <TabsContent value="lore" className="flex flex-col gap-4 pt-4">
            <Suspense fallback={<div role="status" aria-label="세계수를 불러오는 중" className="h-[340px] animate-pulse rounded-xl bg-muted" />}>
              <WorldTreeTab workId={workId} />
            </Suspense>
          </TabsContent>
        </Tabs>
      </main>
    </>
  );
}
