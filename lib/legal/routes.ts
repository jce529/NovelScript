/** 정책·고객센터 주소와 하단 영역 표시 규칙. 클라이언트에서도 쓴다. */
export const SUPPORT_PATH = '/support';
export const REPORT_GUIDE_PATH = '/support#report';
export const CONSENT_PATH = '/auth/consent';

export const POLICY_LINKS = [
  { href: '/terms', label: '이용약관' },
  { href: '/privacy', label: '개인정보 처리방침' },
  { href: '/youth', label: '청소년 보호정책' },
] as const;

export const HELP_LINKS = [
  { href: SUPPORT_PATH, label: '고객센터' },
  { href: REPORT_GUIDE_PATH, label: '신고 안내' },
] as const;

function normalize(pathname: string | null | undefined): string {
  return (pathname ?? '/').split(/[?#]/)[0].replace(/\/+$/, '') || '/';
}

function under(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`);
}

const FOOTER_HIDDEN_PREFIXES = ['/studio', '/admin', '/oauth', CONSENT_PATH];

/** 작업·읽기에 집중하는 화면(스튜디오, 관리자, 회차 뷰어, 연결 승인, 가입 동의)에서는 숨긴다. */
export function isFooterVisible(pathname: string | null | undefined): boolean {
  const path = normalize(pathname);
  if (FOOTER_HIDDEN_PREFIXES.some((prefix) => under(path, prefix))) return false;
  return !/^\/works\/[^/]+\/chapters\/[^/]+$/.test(path);
}

/** 동의 전에도 열 수 있어야 하는 화면: 로그인 절차, 정책 문서, 고객센터. */
const CONSENT_EXEMPT_PREFIXES = ['/auth', '/login', '/signup', SUPPORT_PATH, ...POLICY_LINKS.map((link) => link.href)];

export function isConsentExempt(pathname: string | null | undefined): boolean {
  const path = normalize(pathname);
  return CONSENT_EXEMPT_PREFIXES.some((prefix) => under(path, prefix));
}

/** `next`는 이미 safeReturnPath로 검증한 값이어야 한다. */
export function consentPath(next: string): string {
  return next === '/' ? CONSENT_PATH : `${CONSENT_PATH}?${new URLSearchParams({ next })}`;
}
