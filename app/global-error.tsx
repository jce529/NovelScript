'use client';

import { ErrorNotice } from '@/components/layout/error-notice';
import './globals.css';

/** 루트 레이아웃까지 실패했을 때 쓴다. 레이아웃을 대신하므로 html·body와 스타일을 직접 넣는다. */
export default function GlobalError({ retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <html lang="ko" className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        <title>NovelScript</title>
        <main className="m-auto w-full">
          <ErrorNotice title="NovelScript를 열지 못했어요" retry={retry} />
        </main>
      </body>
    </html>
  );
}
