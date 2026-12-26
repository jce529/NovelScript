import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { listTrash } from '@/lib/works/trash';
import type { TrashItem } from '@/lib/works/trash-view';
import { TrashList } from '@/components/studio/trash-list';

export const metadata = { title: '휴지통' };

const LINK =
  'inline-flex min-h-11 w-fit items-center rounded-md text-sm text-muted-foreground underline hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

export default async function TrashPage() {
  const supabase = await createClient();
  let items: TrashItem[] | null;
  try {
    items = await listTrash(supabase);
  } catch {
    items = null;
  }

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 py-6 md:py-8">
      <div className="flex flex-col gap-2">
        <Link href="/studio" className={LINK}>← 작품 목록</Link>
        <h1 className="text-2xl font-bold">휴지통</h1>
        <p className="text-sm leading-[1.6] text-muted-foreground">
          지운 작품과 회차를 30일 동안 보관해요. 되살리면 비공개 상태로 돌아와서, 다시 발행해야 독자에게 보여요.
        </p>
      </div>
      {items === null ? (
        <p role="alert" className="rounded-xl border bg-card p-4 text-sm">
          휴지통을 불러오지 못했어요. 잠시 후 새로고침해 주세요.
        </p>
      ) : items.length === 0 ? (
        <p className="rounded-xl border bg-card px-4 py-12 text-center text-sm text-muted-foreground">휴지통이 비어 있어요.</p>
      ) : (
        <TrashList items={items} />
      )}
      <p className="text-[13px] leading-[1.6] text-muted-foreground">
        30일이 지나면 되살릴 수 없어요. 독자가 소장한 회차는 그 독자가 계속 읽을 수 있게 남겨 둬요.
      </p>
    </main>
  );
}
