import { LibraryContent, type LibraryRawSearchParams } from '@/app/library/library-content';

export interface LibrarySubscriptionsPageProps {
  searchParams: Promise<LibraryRawSearchParams>;
}

export default async function LibrarySubscriptionsPage({ searchParams }: LibrarySubscriptionsPageProps) {
  return LibraryContent({ tab: 'subscriptions', searchParams });
}
