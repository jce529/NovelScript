import { cn } from '@/lib/utils';

/** 기본 표지 색. 모르는 장르와 장르 없음은 회색이다. 흰 글자와의 대비는 모두 7:1 이상이다. */
const GENRE_COLORS: Record<string, string> = {
  무협: '#7c2d12', 판타지: '#3730a3', 로맨스: '#9d174d', 로맨스판타지: '#86198f', 현대판타지: '#115e59',
  '미스터리/스릴러': '#1e3a5f', 라이트노벨: '#5b21b6', 대체역사: '#713f12', SF: '#155e75', 스포츠: '#166534',
  공포: '#450a0a', 드라마: '#9f1239',
};
const DEFAULT_COLOR = '#334155';

export function defaultCoverColor(genre: string | null | undefined): string {
  return (genre && Object.hasOwn(GENRE_COLORS, genre) && GENRE_COLORS[genre]) || DEFAULT_COLOR;
}

export interface WorkCoverProps {
  title: string;
  coverImageUrl: string | null | undefined;
  genre?: string | null;
  authorName?: string | null;
  /** 이미지 대체 글자. 바로 옆에 제목이 있으면 ''을 준다. */
  alt?: string;
  priority?: boolean;
  /** 표지 위쪽·아래쪽에 배지가 겹치면 기본 표지의 글자를 그만큼 안쪽으로 옮긴다. */
  topBadge?: boolean;
  bottomBadge?: boolean;
  className?: string;
}

/** A-16: 표지가 나오는 모든 곳에서 쓴다. 올린 표지가 없으면 제목과 필명이 들어간 기본 표지를 그린다.
 * 폭은 부모가 정하고 비율은 3:4다. 아주 좁으면 필명, 더 좁으면 제목까지 생략한다(옆에 제목이 있다). */
export function WorkCover({
  title, coverImageUrl, genre = null, authorName = null, alt, priority = false, topBadge = false, bottomBadge = false, className,
}: WorkCoverProps) {
  const pen = authorName?.trim();
  return (
    <span data-slot="work-cover" className={cn('@container block aspect-[3/4] w-full overflow-hidden rounded-md bg-muted', className)}>
      {coverImageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={coverImageUrl} alt={alt ?? `${title} 표지`} loading={priority ? 'eager' : 'lazy'} className="h-full w-full object-cover" />
      ) : (
        <span
          aria-hidden="true"
          data-slot="work-cover-default"
          className={cn(
            'flex h-full w-full flex-col justify-between gap-1 px-[10%] text-left text-white @max-[96px]:px-[8%]',
            topBadge ? 'pt-9' : 'pt-[12%]',
            bottomBadge ? 'pb-9' : 'pb-[12%]',
          )}
          style={{ backgroundColor: defaultCoverColor(genre) }}
        >
          <span
            className="line-clamp-4 leading-[1.3] font-bold break-keep [overflow-wrap:anywhere] @max-[48px]:hidden"
            style={{ fontSize: 'clamp(9px, 11cqw, 24px)' }}
          >
            {title.trim() || '제목'}
          </span>
          {pen ? (
            <span
              className="truncate border-t border-white/40 pt-[6%] leading-[1.4] @max-[96px]:hidden"
              style={{ fontSize: 'clamp(9px, 6.5cqw, 14px)' }}
            >
              {pen}
            </span>
          ) : null}
        </span>
      )}
    </span>
  );
}
