/**
 * 31-02/31-03 loading.tsx skeleton (UI-SPEC "로딩"): header, 5 KPIs, chart (200/160px), 5 table rows.
 * Same heights as the real layout (no shift), `aria-busy` + sr-only `불러오는 중`, pulse stops on reduced motion.
 */
const BLOCK = 'rounded-lg bg-muted animate-pulse motion-reduce:animate-none';

export function EconomySkeleton({ title }: { title: string }) {
  return (
    <main aria-busy="true" className="mx-auto flex max-w-[1240px] flex-col gap-6 px-4 py-6 md:px-6">
      <span className="sr-only">{`${title} 불러오는 중`}</span>
      <div aria-hidden="true" className="h-5 w-56 rounded bg-muted" />
      <div aria-hidden="true" className="flex flex-col gap-4 md:flex-row md:justify-between">
        <div className="flex flex-col gap-2">
          <div className={`${BLOCK} h-7 w-40`} />
          <div className={`${BLOCK} h-4 w-72`} />
        </div>
        <div className={`${BLOCK} h-11 w-full md:h-9 md:w-80`} />
      </div>
      <div aria-hidden="true" className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-5">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className={`${BLOCK} h-[108px] last:col-span-2 md:last:col-span-1`} />
        ))}
      </div>
      <div aria-hidden="true" className="rounded-xl border p-4 md:p-6">
        <div className={`${BLOCK} h-5 w-32`} />
        <div className={`${BLOCK} mt-4 h-40 md:h-[200px]`} />
      </div>
      <div aria-hidden="true" className="rounded-xl border p-4 md:p-6">
        <div className={`${BLOCK} h-5 w-32`} />
        <div className="mt-4 flex flex-col gap-3">
          {Array.from({ length: 5 }, (_, i) => <div key={i} className={`${BLOCK} h-8`} />)}
        </div>
      </div>
    </main>
  );
}
