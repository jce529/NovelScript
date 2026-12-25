/** 가입 인증·비밀번호 재설정 메일 링크의 순수 로직. URL 값은 모두 신뢰하지 않는다. */
import { safeReturnPath } from '@/lib/auth/redirect';

export const RESET_PASSWORD_PATH = '/auth/reset-password';

export type MailLinkType = 'email' | 'recovery';
export type MailLinkFailure = 'other_browser' | 'expired' | 'invalid';

export interface MailLink {
  tokenHash: string;
  type: MailLinkType;
}

export function parseMailLink(tokenHash: unknown, type: unknown): MailLink | null {
  if (type !== 'email' && type !== 'recovery') return null;
  if (typeof tokenHash !== 'string' || !/^[A-Za-z0-9_-]{1,256}$/.test(tokenHash)) return null;
  return { tokenHash, type };
}

/** 템플릿의 `{{ .RedirectTo }}`(콜백 주소)에서 `next`만 꺼낸다. 주소의 호스트는 쓰지 않는다. */
export function nextFromRedirectTo(redirectTo: unknown): string {
  if (typeof redirectTo !== 'string') return '/';
  try {
    return safeReturnPath(new URL(redirectTo, 'https://novelscript.invalid').searchParams.get('next'));
  } catch {
    return '/';
  }
}

const LOST_FLOW_CODES = new Set([
  'pkce_code_verifier_not_found',
  'bad_code_verifier',
  'flow_state_not_found',
  'flow_state_expired',
]);

/** 기존 `code` 링크로 자동 로그인하지 못한 이유. 모르는 오류는 null(일반 실패 안내). */
export function classifyCallbackFailure(errorCode: string | null | undefined): MailLinkFailure | null {
  if (!errorCode) return null;
  if (errorCode === 'otp_expired') return 'expired';
  return LOST_FLOW_CODES.has(errorCode) ? 'other_browser' : null;
}

export function mailLinkErrorPath(reason: MailLinkFailure | null, recovery: boolean): string {
  const params = new URLSearchParams();
  if (reason) params.set('reason', reason);
  if (recovery) params.set('flow', 'recovery');
  const query = params.toString();
  return `/auth/auth-code-error${query ? `?${query}` : ''}`;
}

export interface MailLinkErrorView {
  title: string;
  body: string;
  links: { href: string; label: string }[];
}

const LOGIN = { href: '/login', label: '로그인하기' };
const FORGOT = { href: '/auth/forgot-password', label: '재설정 메일 다시 받기' };
const SIGNUP = { href: '/signup', label: '가입 화면으로 가기' };

/** 정해진 값만 문구로 바꾼다. 인증 완료 여부는 확인하지 않았으므로 단정하지 않는다. */
export function mailLinkErrorView(reason: unknown, flow: unknown): MailLinkErrorView {
  if (flow === 'recovery') {
    return {
      title: '비밀번호 재설정을 이어갈 수 없어요',
      body:
        reason === 'other_browser'
          ? '재설정을 요청한 브라우저가 아니거나 시간이 지나 링크를 확인하지 못했어요. 재설정 메일을 다시 받아 주세요.'
          : reason === 'expired'
            ? '링크가 만료됐거나 이미 사용됐어요. 재설정 메일을 다시 받아 주세요.'
            : '링크를 확인하지 못했어요. 재설정 메일을 다시 받아 주세요.',
      links: [FORGOT, LOGIN],
    };
  }
  switch (reason) {
    case 'other_browser':
      return {
        title: '자동으로 로그인하지 못했어요',
        body: '가입한 브라우저가 아닌 곳에서 메일 링크를 열었다면 이메일 인증은 이미 끝났을 수 있어요. 로그인해 보세요.',
        links: [LOGIN],
      };
    case 'expired':
      return {
        title: '링크가 만료됐거나 이미 사용됐어요',
        body: '이미 인증을 마쳤다면 바로 로그인할 수 있어요. 로그인할 때 인증이 필요하다고 나오면 가입 화면에서 메일을 다시 요청해 주세요.',
        links: [LOGIN, SIGNUP],
      };
    case 'invalid':
      return {
        title: '링크가 올바르지 않아요',
        body: '메일에 있는 링크를 끝까지 그대로 열었는지 확인해 주세요.',
        links: [LOGIN],
      };
    default:
      return { title: '로그인하지 못했어요', body: '다시 시도해 주세요.', links: [LOGIN] };
  }
}
