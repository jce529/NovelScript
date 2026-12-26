import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import { isUuid } from '@/lib/uuid';
import { getWork } from '@/lib/works/actions';
import type { SerialStatus } from '@/app/studio/[workId]/settings/actions';
import { SETTINGS_SECTIONS } from '@/app/studio/[workId]/settings/sections';

// 섹션 순서: 표지 → 연령 등급 → 연재 상태 → 태그 → 댓글 허용 → 작품 삭제. 목록은 ./sections.tsx 의 SETTINGS_SECTIONS 에 한 줄씩 추가한다.
async function resolveWorkSerialStatus(
  supabase: SupabaseClient,
  work: { id: string; serial_status?: unknown },
  ownerId: string,
): Promise<SerialStatus> {
  if (work.serial_status === 'completed' || work.serial_status === 'ongoing') {
    return work.serial_status;
  }
  try {
    const fromFn = (supabase as unknown as { from?: SupabaseClient['from'] }).from;
    if (typeof fromFn !== 'function') return 'ongoing';
    const { data } = await supabase
      .from('works')
      .select('serial_status')
      .eq('id', work.id)
      .eq('owner_id', ownerId)
      .is('deleted_at', null)
      .maybeSingle();
    return data?.serial_status === 'completed' ? 'completed' : 'ongoing';
  } catch {
    return 'ongoing';
  }
}

async function loadWorkTags(supabase: SupabaseClient, workId: string): Promise<string[]> {
  try {
    const fromFn = (supabase as unknown as { from?: SupabaseClient['from'] }).from;
    if (typeof fromFn !== 'function') return [];
    const { data } = await supabase
      .from('work_tags')
      .select('tag')
      .eq('work_id', workId)
      .order('position', { ascending: true });
    return Array.isArray(data)
      ? data.map((row) => row?.tag).filter((tag): tag is string => typeof tag === 'string')
      : [];
  } catch {
    return [];
  }
}

async function loadPenName(supabase: SupabaseClient, ownerId: string): Promise<string | null> {
  try {
    const { data } = await supabase.from('profiles').select('pen_name').eq('id', ownerId).maybeSingle();
    return typeof data?.pen_name === 'string' ? data.pen_name : null;
  } catch {
    return null; // 기본 표지에서 필명만 빠진다.
  }
}

const focusRingClass =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

export default async function WorkSettingsPage({
  params,
}: {
  params: Promise<{ workId: string }>;
}) {
  const { workId } = await params;
  if (!isUuid(workId)) notFound();
  const supabase = (await createClient()) as unknown as SupabaseClient;
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const work = user ? await getWork(supabase, { ownerId: user.id, workId }) : null;
  if (!user || !work || (work.owner_id && work.owner_id !== user.id)) {
    return (
      <div className="space-y-4">
        <h1 className="text-lg font-semibold leading-[1.2]">작품을 찾을 수 없어요</h1>
        <Link
          href="/studio"
          className={`inline-flex min-h-11 items-center rounded-md text-sm font-semibold text-primary underline ${focusRingClass}`}
        >
          ← 작품 목록
        </Link>
      </div>
    );
  }

  const serialStatus = await resolveWorkSerialStatus(
    supabase,
    work as { id: string; serial_status?: unknown },
    user.id,
  );

  const [tags, penName] = await Promise.all([loadWorkTags(supabase, workId), loadPenName(supabase, user.id)]);

  return (
    <div className="flex w-full min-w-0 max-w-[960px] flex-col gap-6">
      <header className="min-w-0 space-y-2">
        <Link
          href={`/studio/${workId}`}
          className={`inline-flex min-h-11 items-center rounded-md text-xs font-normal text-muted-foreground underline hover:text-foreground ${focusRingClass}`}
        >
          ← 작품 홈
        </Link>
        <h1 className="text-lg font-semibold leading-[1.2]">작품 설정</h1>
      </header>

      <section
        aria-label="작품 기본 정보"
        className="min-w-0 space-y-2 rounded-xl border bg-card p-4"
      >
        <h2 className=" min-w-0 break-words text-sm font-semibold leading-[1.2]">
          {work.title}
        </h2>
        {work.synopsis && (
          <p className="min-w-0 break-words text-xs font-normal leading-[1.5] text-muted-foreground">
            {work.synopsis}
          </p>
        )}
      </section>

      <div className="flex min-w-0 flex-col gap-4">
        {SETTINGS_SECTIONS.map((section) => (
          <div key={section.key} className="min-w-0">
            {section.render({
              workId,
              serialStatus,
              tags,
              title: work.title,
              genre: work.genre ?? null,
              penName,
              coverImageUrl: work.cover_image_url ?? null,
              coverRemovedReason: work.cover_removed_reason ?? null,
              ageRating: work.age_rating ?? null,
              commentsEnabled: (work as { comments_enabled?: boolean }).comments_enabled !== false,
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
