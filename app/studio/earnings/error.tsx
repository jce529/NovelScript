'use client';

import { EconomyPageError } from '@/components/studio/economy-page-error';

export default function EarningsError({ retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return <EconomyPageError retry={retry} />;
}
