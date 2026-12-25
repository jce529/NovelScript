'use client';

import Link from 'next/link';
import { ErrorNotice } from '@/components/layout/error-notice';

/** 앱 공통 오류 화면. SiteHeader는 서버에서 로그인 정보를 읽어야 해서 여기서는 로고만 둔다. */
export default function AppError({ retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <>
      <header className="flex h-14 items-center border-b border-border bg-background px-4">
        <Link href="/" className="text-lg font-semibold">NovelScript</Link>
      </header>
      <main className="mx-auto w-full max-w-[1152px]">
        <ErrorNotice title="화면을 불러오지 못했어요" retry={retry} />
      </main>
    </>
  );
}
