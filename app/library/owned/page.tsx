import { LibraryContent, type LibraryRawSearchParams } from '@/app/library/library-content';

export interface LibraryOwnedPageProps {
  searchParams: Promise<LibraryRawSearchParams>;
}

export default async function LibraryOwnedPage({ searchParams }: LibraryOwnedPageProps) {
  return LibraryContent({ tab: 'owned', searchParams });
}
