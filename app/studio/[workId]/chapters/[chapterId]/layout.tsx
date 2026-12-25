import { notFound } from 'next/navigation';
import { isUuid } from '@/lib/uuid';

/** 편집 화면은 클라이언트 컴포넌트라서 주소의 ID 형식은 여기서 확인한다. */
export default async function ChapterEditorLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ workId: string; chapterId: string }>;
}) {
  const { workId, chapterId } = await params;
  if (!isUuid(workId) || !isUuid(chapterId)) notFound();
  return children;
}
