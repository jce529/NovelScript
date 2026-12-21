import { safeReturnPath } from '@/lib/auth/redirect';
import { isVerificationProvider, type VerificationProvider } from '@/lib/auth/verification';

/**
 * Phase 25 (D-07·D-10·D-12): social identity linking round trip.
 *
 * Start screen → `linkIdentity` → provider → GoTrue → `/auth/callback?intent=link&provider&next`.
 * Success comes back with `code`; failures come back WITHOUT `code`, as
 * `error` / `error_code` / `error_description` (GoTrue `getErrorQueryString`):
 *   - `error_code=identity_already_exists` (`error=server_error`) → already_linked
 *   - `error=access_denied` with no `error_code` (user cancelled at the provider) → cancelled
 *   - anything else → failed
 * `manual_linking_disabled` never reaches the callback: `linkIdentity()` returns it immediately.
 *
 * Results travel back to the start screen as `identity=linked` or
 * `identity_error=already_linked|cancelled|failed` (+ `provider` for already_linked). They are a
 * hint for a one-time toast only; the screen state always comes from the server `getUser()`.
 */

export type LinkFailure = 'already_linked' | 'cancelled' | 'failed';
export type LinkResult = { identity: 'linked' } | { identity_error: LinkFailure; provider?: VerificationProvider };

export const IDENTITY_SECTION_ID = 'identity-verification';
/** Account screen of the settings hub (Phase 32 moved the old account page here). */
export const LINK_DEFAULT_RETURN = '/settings/account';
/** Query keys this flow owns; everything else in the return URL is preserved. */
export const LINK_RESULT_KEYS = ['identity', 'identity_error', 'provider'] as const;

const LINK_FAILURES: readonly LinkFailure[] = ['already_linked', 'cancelled', 'failed'];

export function isLinkFailure(value: unknown): value is LinkFailure {
  return typeof value === 'string' && (LINK_FAILURES as readonly string[]).includes(value);
}

/** null when the callback carries no error at all. */
export function classifyLinkError(q: { error?: string | null; error_code?: string | null }): LinkFailure | null {
  const error = q.error || null;
  const code = q.error_code || null;
  if (!error && !code) return null;
  if (code === 'identity_already_exists') return 'already_linked';
  if (error === 'access_denied' && !code) return 'cancelled';
  return 'failed';
}

/** A validated start path; missing or rejected input falls back to the account screen. */
export function linkReturnPath(next: string | null | undefined): string {
  if (!next) return LINK_DEFAULT_RETURN;
  const safe = safeReturnPath(next);
  return safe === '/' && next !== '/' ? LINK_DEFAULT_RETURN : safe;
}

const BASE = 'https://novelscript.invalid';

/** Merge a result into a (validated) path, keeping its other query keys and hash. */
export function withLinkResult(path: string, result: LinkResult | null): string {
  const url = new URL(linkReturnPath(path), BASE);
  for (const key of LINK_RESULT_KEYS) url.searchParams.delete(key);
  if (result && 'identity' in result) url.searchParams.set('identity', 'linked');
  if (result && 'identity_error' in result) {
    url.searchParams.set('identity_error', result.identity_error);
    if (result.provider) url.searchParams.set('provider', result.provider);
  }
  return `${url.pathname}${url.search}${url.hash}`;
}

/** Remove only this flow's keys (used by the toast after it has read them). */
export function stripLinkResult(pathWithQuery: string): string {
  const url = new URL(pathWithQuery, BASE);
  for (const key of LINK_RESULT_KEYS) url.searchParams.delete(key);
  return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * Account screen anchor that returns to `returnTo` after linking. Used by the publish screen
 * (`/settings/account?next=<chapter>#identity-verification`).
 */
export function identityVerificationHref(returnTo?: string | null): string {
  const next = returnTo ? linkReturnPath(returnTo) : LINK_DEFAULT_RETURN;
  const query = next === LINK_DEFAULT_RETURN ? '' : `?${new URLSearchParams({ next }).toString()}`;
  return `${LINK_DEFAULT_RETURN}${query}#${IDENTITY_SECTION_ID}`;
}

/** Duplicate links always land on the account section, which shows the 3-step guidance (D-10). */
export function alreadyLinkedPath(next: string, provider: VerificationProvider): string {
  const query = new URLSearchParams();
  const safeNext = linkReturnPath(next);
  if (safeNext !== LINK_DEFAULT_RETURN) query.set('next', safeNext);
  query.set('identity_error', 'already_linked');
  query.set('provider', provider);
  return `${LINK_DEFAULT_RETURN}?${query.toString()}#${IDENTITY_SECTION_ID}`;
}

/** `redirectTo` for `linkIdentity`; the callback re-validates every value. */
export function buildLinkRedirectTo(origin: string, provider: VerificationProvider, returnTo: string): string {
  const query = new URLSearchParams({ intent: 'link', provider, next: linkReturnPath(returnTo) });
  return `${origin}/auth/callback?${query.toString()}`;
}

export function parseLinkProvider(value: string | null | undefined): VerificationProvider | null {
  return isVerificationProvider(value) ? value : null;
}

export const LINK_TOAST_COPY = {
  linked: '본인 확인을 마쳤어요',
  cancelled: '연결을 취소했어요. 필요하면 다시 연결할 수 있어요.',
  failed: '계정을 연결하지 못했어요. 잠시 후 다시 시도해 주세요. 계속 안 되면 문의해 주세요.',
} as const;

export type LinkToast = keyof typeof LINK_TOAST_COPY;

/**
 * What the start screen does with the result query, once.
 * - `toast`: success only when the SERVER says the account is verified (a hand-made
 *   `?identity=linked` never shows a false success); already_linked has no toast, the account
 *   section shows its inline alert instead (UI-SPEC 2·3).
 * - `consume`: whether any result key is present and must be stripped from the URL.
 */
export function readLinkResult(
  params: { get(name: string): string | null },
  verified: boolean,
): { toast: LinkToast | null; consume: boolean } {
  const identity = params.get('identity');
  const error = params.get('identity_error');
  const consume = identity !== null || error !== null || params.get('provider') !== null;
  if (error === 'cancelled') return { toast: 'cancelled', consume };
  if (error === 'failed') return { toast: 'failed', consume };
  if (error === null && identity === 'linked' && verified) return { toast: 'linked', consume };
  return { toast: null, consume };
}

/** Provider of a duplicate-link error, or null (only allow-listed values are shown). */
export function readAlreadyLinked(params: { get(name: string): string | null }): VerificationProvider | null {
  return params.get('identity_error') === 'already_linked' ? parseLinkProvider(params.get('provider')) : null;
}
