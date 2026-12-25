import { notFound } from 'next/navigation';
import { cookies } from 'next/headers';
import type { Metadata, Viewport } from 'next';
import { createClient } from '@/lib/supabase/server';
import { getPublicChapter, listPublicChapters } from '@/lib/chapters/actions';
import { getPublicWork } from '@/lib/works/actions';
import { getChapterReadingState } from '@/lib/reader/chapter-reading';
import { getSubscriptionState } from '@/lib/reader/subscriptions';
import { commentFailure, getChapterComments, type ChapterCommentsPage, type CommentResult } from '@/lib/reader/comments';
import { VIEWER_COOKIE, parseViewerPreferences } from '@/lib/reader/viewer-preferences';
import { isUuid } from '@/lib/uuid';
import { createPublicClient } from '@/lib/seo/public-client';
import { buildChapterMetadata } from '@/lib/seo/work-metadata';
import { ViewerShell } from '@/components/reader/viewer-shell';
import { submitReportAction } from './actions';

// 03-16: safe-area insets for the fixed viewer bars (root layout is owned by 03-17).
export const viewport: Viewport = { viewportFit: 'cover' };

export async function generateMetadata({ params }: { params: Promise<{ workId: string; chapterId: string }> }): Promise<Metadata> {
  return buildChapterMetadata(createPublicClient(), await params);
}

export default async function ViewerPage({
  params,
}: {
  params: Promise<{ workId: string; chapterId: string }>;
}) {
  const { workId, chapterId } = await params;
  if (!isUuid(workId) || !isUuid(chapterId)) notFound();
  const [supabase, cookieStore] = await Promise.all([createClient(), cookies()]);
  const [work, chapter, toc, { data: { user } }] = await Promise.all([
    getPublicWork(supabase, { workId }),
    getPublicChapter(supabase, { chapterId }),
    listPublicChapters(supabase, { workId }),
    supabase.auth.getUser(),
  ]);
  if (!chapter || chapter.workId !== workId) notFound();
  // 06 BUG-02: a chapter the reader owns stays open after its work stops being public.
  const workHidden = !work;
  if (workHidden && !chapter.hidden) notFound();

  const index = toc.findIndex((c) => c.id === chapterId);
  const prev = index > 0 ? toc[index - 1] : null;
  const next = index >= 0 && index < toc.length - 1 ? toc[index + 1] : null;

  const initialPreferences = parseViewerPreferences(cookieStore.get(VIEWER_COOKIE)?.value);

  // Saved position only for a signed-in reader of a genuinely readable chapter (no content, no lookup otherwise).
  const readable = chapter.accessState === 'readable' && chapter.content !== null;
  let initialReadingState = null;
  if (user && readable) {
    try {
      initialReadingState = await getChapterReadingState(supabase, { userId: user.id, chapterId });
    } catch {
      initialReadingState = null;
    }
  }
  let initialSubscribed = false;
  if (user) {
    try {
      initialSubscribed = await getSubscriptionState(supabase, { workId, userId: user.id });
    } catch {
      initialSubscribed = false;
    }
  }

  // 29-04: first comment page (latest, 20) for the bottom-bar count and the panel. Works for guests;
  // a closed work still lists its comments (D-14). Failure never blocks the chapter itself.
  // A retained (no longer public) chapter has no comments: the DB refuses them and the shell hides the panel.
  let initialComments: CommentResult<{ page: ChapterCommentsPage }>;
  try {
    initialComments = chapter.hidden
      ? commentFailure('chapter_unavailable')
      : await getChapterComments(supabase, { workId, chapterId });
  } catch {
    initialComments = commentFailure('load_failed');
  }

  return (
    <ViewerShell
      // A new chapter is a new visit: remount for a fresh session id and scroll start.
      key={chapter.id}
      workId={workId} chapter={chapter} prev={prev} next={next} toc={toc}
      loggedIn={Boolean(user)}
      onSubmitReport={submitReportAction}
      initialPreferences={initialPreferences}
      initialReadingState={initialReadingState}
      initialSubscribed={initialSubscribed}
      initialComments={initialComments}
      workHidden={workHidden}
    />
  );
}
