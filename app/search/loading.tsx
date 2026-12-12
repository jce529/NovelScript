import { SiteHeader } from '@/components/layout/site-header';

export default function Loading() {
  return (
    <>
      <SiteHeader />
      <main aria-busy="true" aria-label="검색 결과 불러오는 중" className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-6">
        <div aria-hidden className="flex flex-col gap-4 motion-safe:animate-pulse">
          <div className="h-4 w-48 rounded-lg bg-muted" />
          <div className="flex gap-2">
            {Array.from({ length: 4 }, (_, i) => <div key={i} className="h-11 w-20 rounded-full bg-muted" />)}
          </div>
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="flex gap-3 rounded-lg border border-border p-2">
              <div className="aspect-[3/4] w-14 shrink-0 rounded-md bg-muted" />
              <div className="flex flex-1 flex-col gap-2">
                <div className="h-4 w-3/4 rounded-lg bg-muted" />
                <div className="h-3 w-1/2 rounded-lg bg-muted" />
              </div>
            </div>
          ))}
        </div>
      </main>
    </>
  );
}
