'use client';

import { Button } from '@/components/ui/button';
import { useTokenTopup } from '@/components/payment/token-topup-provider';

/** 32-05 (D-09): opens the existing top-up dialog (provider is mounted in the root layout). */
export function WalletTopupButton({ variant = 'default' }: { variant?: 'default' | 'outline' }) {
  const { openTopup } = useTokenTopup();
  return (
    <Button
      type="button"
      variant={variant}
      className="h-11 min-w-11 px-4"
      onClick={() => openTopup({ source: 'header', returnPath: '/settings/wallet' })}
    >
      토큰 충전
    </Button>
  );
}
