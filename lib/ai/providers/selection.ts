import type { ProviderId } from './types';
import { defaultModelFor, isKnownModel, PROVIDER_MODELS } from './catalog';

export type KeySource = 'service' | 'byok';
export interface Selection { providerId: ProviderId; model: string; keySource: KeySource }
export type ByokModelMap = Partial<Record<ProviderId, string[]>>;
/** Client-safe service-key availability: one boolean per provider, never key values or env names. */
export type ServiceAvailability = Record<ProviderId, boolean>;
export interface ModelChoice {
  value: string; providerId: ProviderId; model: string; keySource: KeySource; displayName: string; description: string; badge: 'BYOK' | '서비스 키';
  disabled: boolean; unavailableReason: string | null;
}
export const SERVICE_KEY_UNAVAILABLE_REASON = '서비스 키가 설정되지 않았어요. 내 API 키를 등록하면 사용 가능해요.';
export const KEY_SOURCE_LABEL: Record<KeySource, '서비스 키' | 'BYOK'> = { service: '서비스 키', byok: 'BYOK' };
export function encodeSelection(s: Selection): string { return `${s.providerId}:${s.model}:${s.keySource}`; }
export function decodeSelection(value: string): Selection | null {
  const parts = value.split(':');
  if (parts.length !== 2 && parts.length !== 3) return null;
  const [provider, model, source = 'service'] = parts;
  if (!Object.hasOwn(PROVIDER_MODELS, provider) || !isKnownModel(provider as ProviderId, model)) return null;
  if (source !== 'service' && source !== 'byok') return null;
  return { providerId: provider as ProviderId, model, keySource: source };
}
/**
 * Service rows are never hidden: without a confirmed service key (missing availability = fail closed)
 * they stay in catalog order but disabled with a fixed reason. BYOK rows come only from the catalog
 * intersection and are independent of service availability.
 */
export function buildModelChoices(byok: ByokModelMap, serviceAvailability?: ServiceAvailability): ModelChoice[] {
  const choices: ModelChoice[] = [];
  for (const providerId of Object.keys(PROVIDER_MODELS) as ProviderId[]) {
    const serviceEnabled = serviceAvailability?.[providerId] === true;
    const byokIds = intersectWithCatalog(providerId, byok[providerId] ?? []);
    for (const info of PROVIDER_MODELS[providerId]) {
      const service: Selection = { providerId, model: info.id, keySource: 'service' };
      choices.push({
        value: encodeSelection(service), ...service, displayName: info.displayName, description: info.description, badge: KEY_SOURCE_LABEL.service,
        disabled: !serviceEnabled, unavailableReason: serviceEnabled ? null : SERVICE_KEY_UNAVAILABLE_REASON,
      });
      if (byokIds.includes(info.id)) {
        const selection: Selection = { ...service, keySource: 'byok' };
        choices.push({
          value: encodeSelection(selection), ...selection, displayName: info.displayName, description: info.description, badge: KEY_SOURCE_LABEL.byok,
          disabled: false, unavailableReason: null,
        });
      }
    }
  }
  return choices;
}
export function intersectWithCatalog(providerId: ProviderId, ids: readonly string[]): string[] {
  const allowed = new Set(ids);
  return PROVIDER_MODELS[providerId].filter(({ id }) => allowed.has(id)).map(({ id }) => id);
}
/** 계정 기본값을 그대로 쓸 수 없는 원인. 패널 진입(resolveDefaultProviderModel)과 키 삭제(resolveDeleteReplacement)가 함께 쓴다. */
export type DefaultFallbackReason = 'not_set' | 'model_retired' | 'byok_key_missing' | 'byok_model_unavailable' | 'load_failed';
export type DefaultFallback = {
  reason: DefaultFallbackReason;
  /** 작가가 원래 설정한 기본값(퇴역한 모델 ID일 수 있음). 미설정이거나 읽을 수 없으면 null. */
  original: Selection | null;
  /** 대체 후보. */
  suggested: Selection;
  /** 비용 주체가 BYOK → 서비스 키로 바뀌므로(또는 바뀌는지 알 수 없으므로) 작가의 명시 동의 전에는 호출하면 안 된다. */
  requiresConsent: boolean;
};
/** 키를 지우면 계정 기본값이 무엇으로 바뀌는지. `stored`는 대체 전 원래 설정값이어야 한다. 바뀌지 않으면 null. */
export function resolveDeleteReplacement(stored: Selection, deletedProvider: ProviderId): DefaultFallback | null {
  if (stored.providerId !== deletedProvider || stored.keySource !== 'byok') return null;
  const suggested: Selection = isKnownModel(stored.providerId, stored.model)
    ? { ...stored, keySource: 'service' }
    : { providerId: 'gemini', model: defaultModelFor('gemini'), keySource: 'service' };
  return { reason: 'byok_key_missing', original: stored, suggested, requiresConsent: true };
}
/** 동의 카드가 없는 화면용: 동의가 필요한 대체는 쓰지 않고 원래 BYOK 선택을 돌려줘 서버가 거절하게 한다.
 * 원래 선택을 알 수 없거나 퇴역한 모델이면 null(쓸 수 있는 선택 없음). */
export function selectionWithoutConsent({ selection, fallback }: { selection: Selection; fallback?: DefaultFallback }): Selection | null {
  if (!fallback?.requiresConsent) return selection;
  const { original } = fallback;
  return original && isKnownModel(original.providerId, original.model) ? original : null;
}
