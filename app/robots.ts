import type { MetadataRoute } from 'next';
import { getSiteUrl } from '@/lib/seo/site';

/**
 * 앞부분이 같은 주소를 모두 막으므로 `/auth/`의 끝 빗금을 빼면 `/author`까지 막힌다.
 * 예전 계정 주소는 막혀 있는 설정 화면으로 넘기기만 하므로 넣지 않는다.
 * 관리자 화면은 비로그인에게 404라 검색에 잡히지 않는다. 주소를 알리지 않으려고 목록에 넣지 않는다.
 * 검색 결과 화면은 여기서 막지 않고 화면의 noindex로 뺀다(막으면 noindex를 읽지 못한다).
 */
const PRIVATE_PATHS = [
  '/studio', '/settings', '/library', '/write/', '/login', '/signup',
  '/auth/', '/oauth/', '/api/', '/mcp',
];

export default function robots(): MetadataRoute.Robots {
  const site = getSiteUrl();
  return {
    rules: { userAgent: '*', allow: '/', disallow: PRIVATE_PATHS },
    // 사이트맵 줄은 절대 주소여야 하므로 기준 주소가 없으면 뺀다.
    ...(site ? { sitemap: `${site.origin}/sitemap.xml` } : {}),
  };
}
