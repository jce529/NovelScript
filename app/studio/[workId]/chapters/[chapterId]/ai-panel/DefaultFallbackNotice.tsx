'use client';

import Link from 'next/link';
import { AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FALLBACK_COPY, REPLACEMENT_COPY, fallbackCopy } from '@/lib/ai/providers/byok-copy';
import type { DefaultFallback } from '@/lib/ai/providers/selection';
import { DASHBOARD_ROUTES } from '@/lib/studio/dashboard-routes';
import { AiPanelNotice } from './AiPanelNotice';

export interface DefaultFallbackNoticeProps {
  fallback: DefaultFallback;
  onConsent: () => void;
  onPickOther: () => void;
  onDismiss: () => void;
}

/** BUG-02: 계정 기본 모델을 쓸 수 없어 대체됐을 때의 이유·해결 링크·선택지.
 * 비용 주체가 바뀌는 대체(requiresConsent)는 전송이 거절됐을 때와 같은 동의 카드(AiPanelNotice)로, 그 외는
 * 닫을 수 있는 안내 배너로 보여 준다. 패널을 열 때 뜨는 카드라 포커스를 가져오지 않는다(본문 편집을 끊지 않도록). */
export function DefaultFallbackNotice({ fallback, onConsent, onPickOther, onDismiss }: DefaultFallbackNoticeProps) {
  const { reason, original, suggested, requiresConsent } = fallback;
  const copy = fallbackCopy(fallback);

  if (requiresConsent) {
    return (
      <div role="alert" data-fallback-reason={reason}>
        <AiPanelNotice
          id="ai-default-fallback"
          className="max-h-none"
          notice={{
            variant: 'error', title: copy.title, body: `${copy.reason} ${REPLACEMENT_COPY.offer(suggested)}`,
            meta: null, reasonLine: null, retryable: false, removeUserTurn: false, restoreInput: false, refreshBalance: false,
            byokAction: { kind: 'replacement', selection: { ...suggested, keySource: 'service' }, original: original ?? suggested },
          }}
          disabled={false}
          consentLabel={REPLACEMENT_COPY.continue}
          cancelLabel={FALLBACK_COPY.pickOther}
          onUseServiceKey={onConsent}
          onCancelReplacement={onPickOther}
        />
      </div>
    );
  }

  return (
    <div role="status" data-fallback-reason={reason} className="rounded-lg border border-border bg-muted p-3">
      <div className="flex items-start gap-2">
        <AlertCircle aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <div className="flex flex-1 flex-col gap-2">
          <p className="text-sm font-medium break-keep">{copy.title}</p>
          <p className="text-sm break-keep">{copy.reason}</p>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" variant="outline" onClick={onDismiss}>{FALLBACK_COPY.dismiss}</Button>
            <Link className="text-xs underline" href={DASHBOARD_ROUTES.writerAi.href}>{FALLBACK_COPY.fixLink}</Link>
          </div>
        </div>
      </div>
    </div>
  );
}
