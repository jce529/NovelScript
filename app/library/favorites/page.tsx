import { LibraryContent, type LibraryRawSearchParams } from '@/app/library/library-content';

export interface LibraryFavoritesPageProps {
  searchParams: Promise<LibraryRawSearchParams>;
}

export default async function LibraryFavoritesPage({ searchParams }: LibraryFavoritesPageProps) {
  return LibraryContent({ tab: 'favorites', searchParams });
}
