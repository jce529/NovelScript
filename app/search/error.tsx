'use client';

import { SearchErrorCard } from '@/components/reader/search-results';

// This Next version passes `retry` (re-fetch + re-render) to error boundaries.
export default function SearchError({ retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-6">
      <SearchErrorCard onRetry={() => retry()} />
    </main>
  );
}
