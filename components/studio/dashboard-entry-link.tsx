import Link from 'next/link';

import { buttonVariants } from '@/components/ui/button';

/** 30-07 (D-01/D-16): 작가 대시보드 경로. */
export const STUDIO_DASHBOARD_HREF = '/studio/dashboard';

/** `/studio` 작품 목록 헤더의 보조(아웃라인) `대시보드` 링크. `새 작품 만들기` 왼쪽에 둔다. */
export function StudioDashboardLink() {
  return (
    <Link
      href={STUDIO_DASHBOARD_HREF}
      className={buttonVariants({ variant: 'outline', className: 'min-h-11 px-4 font-semibold md:min-h-10' })}
    >
      대시보드
    </Link>
  );
}
