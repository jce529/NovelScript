'use client';

import { TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { BUTTON_ROW } from '@/components/ui/button-row';

/** 공통 오류 안내. 오류 내용은 받지도 보여 주지도 않는다. */
export function ErrorNotice({ title, retry }: { title: string; retry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-4 px-4 py-12 text-center">
      <TriangleAlert aria-hidden="true" className="size-8 text-muted-foreground" />
      <h1 className="text-lg leading-[1.2] font-semibold">{title}</h1>
      <p className="text-sm break-keep text-muted-foreground">잠시 후 다시 시도해 주세요.</p>
      <div className={BUTTON_ROW}>
        <Button type="button" className="min-h-11 px-4 text-sm font-semibold" onClick={() => retry()}>다시 시도</Button>
        {/* 앱이 깨진 상태일 수 있어 화면 이동이 아니라 새로 불러온다. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <Button className="min-h-11 px-4 text-sm font-semibold" variant="outline" nativeButton={false} render={<a href="/" />}>홈으로 가기</Button>
      </div>
    </div>
  );
}
