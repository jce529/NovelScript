import { notFound } from 'next/navigation';
import { isUuid } from '@/lib/uuid';
import { isAuthorMissing } from './public-author';

/**
 * loading.tsx가 먼저 전송되면 응답 코드가 200으로 굳는다. 그래서 없는 작가인지는
 * 로딩 화면보다 바깥인 여기서 확인한다. 안내 화면은 app/author/not-found.tsx다.
 */
export default async function AuthorLayout({ children, params }: { children: React.ReactNode; params: Promise<{ authorId: string }> }) {
  const { authorId } = await params;
  if (!isUuid(authorId) || (await isAuthorMissing(authorId))) notFound();
  return children;
}
