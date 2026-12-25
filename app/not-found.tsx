import type { Metadata } from 'next';
import Link from 'next/link';
import { BookOpen } from 'lucide-react';
import { SiteHeader } from '@/components/layout/site-header';
import { Button } from '@/components/ui/button';
import { BUTTON_ROW } from '@/components/ui/button-row';

export const metadata: Metadata = { title: '페이지를 찾을 수 없어요' };

/**
 * 앱 공통 404. 권한 없는 사람이 연 관리자 주소도 이 화면이라서(D-03),
 * 왜 못 여는지 추측할 수 있는 말은 넣지 않는다.
 */
export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-[1152px] flex-col items-center gap-4 px-4 py-12 text-center">
        <BookOpen aria-hidden className="size-8 text-muted-foreground" />
        <h1 className="text-lg leading-[1.2] font-semibold">페이지를 찾을 수 없어요</h1>
        <p className="text-sm text-balance break-keep text-muted-foreground">주소가 잘못됐거나, 지워졌거나 비공개로 바뀐 페이지일 수 있어요.</p>
        <div className={BUTTON_ROW}>
          <Button className="min-h-11 px-4 text-sm font-semibold" nativeButton={false} render={<Link href="/" />}>홈으로 가기</Button>
          <Button className="min-h-11 px-4 text-sm font-semibold" variant="outline" nativeButton={false} render={<Link href="/search" />}>작품 검색하기</Button>
        </div>
      </main>
    </>
  );
}
