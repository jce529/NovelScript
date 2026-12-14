import { LibraryContent, type LibraryRawSearchParams } from '@/app/library/library-content';

export interface LibraryPageProps {
  searchParams: Promise<LibraryRawSearchParams>;
}

/** `/library`는 리다이렉트 없이 이어 읽기를 직접 렌더한다(UI-SPEC 1절). */
export default async function LibraryPage({ searchParams }: LibraryPageProps) {
  return LibraryContent({ tab: 'reading', searchParams });
}
