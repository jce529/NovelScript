import type { Metadata } from 'next';

export const SITE_NAME = 'NovelScript';
export const SITE_DESCRIPTION = '웹소설을 쓰고 읽는 NovelScript';

/** 임시 공유 그림. 표지(A-17)가 정해지기 전까지 모든 화면이 같은 그림을 쓴다. */
const SHARE_IMAGE = { url: '/og-default.png', width: 1200, height: 630, alt: SITE_NAME };

const DESCRIPTION_MAX = 120;

/**
 * 서비스 기준 주소. `SITE_URL` 하나로만 받는다(예: https://example.com).
 * 비었거나 http(s) 주소가 아니면 null이고, 그때는 절대 주소가 꼭 필요한 정보만 빠진다.
 * 미리 만들어 두는 화면이 있어 빌드할 때와 실행할 때 모두 같은 값이 있어야 한다.
 */
export function getSiteUrl(raw: string | undefined = process.env.SITE_URL): URL | null {
  const value = raw?.trim();
  if (!value || !URL.canParse(value)) return null;
  const url = new URL(value);
  return url.protocol === 'https:' || url.protocol === 'http:' ? new URL(url.origin) : null;
}

/** 줄바꿈·연속 공백을 정리하고 미리보기 길이로 자른다. 비면 기본 설명을 쓴다. */
export function toDescription(text: string | null | undefined, fallback: string = SITE_DESCRIPTION): string {
  const clean = (text ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return fallback;
  const chars = Array.from(clean);
  return chars.length <= DESCRIPTION_MAX ? clean : `${chars.slice(0, DESCRIPTION_MAX - 1).join('').trimEnd()}…`;
}

/** openGraph는 화면별 값이 상위 값을 통째로 덮으므로 공통 항목을 매번 함께 넣는다. */
export const BASE_OPEN_GRAPH = {
  siteName: SITE_NAME,
  locale: 'ko_KR',
  type: 'website',
  images: [SHARE_IMAGE],
} as const satisfies Metadata['openGraph'];

/** 공개 화면의 제목·설명·대표 주소·공유 정보. og 제목과 설명은 Next.js가 title/description에서 채운다. */
export function publicPageMetadata(input: {
  path: string;
  title?: Metadata['title'];
  description?: string;
  openGraph?: Metadata['openGraph'];
}): Metadata {
  return {
    ...(input.title === undefined ? {} : { title: input.title }),
    description: input.description ?? SITE_DESCRIPTION,
    alternates: { canonical: input.path },
    openGraph: { ...BASE_OPEN_GRAPH, url: input.path, ...input.openGraph } as Metadata['openGraph'],
  };
}
