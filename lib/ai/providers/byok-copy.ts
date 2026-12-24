import { PROVIDER_MODELS } from './catalog';
import type { DefaultFallback, DefaultFallbackReason, Selection } from './selection';
import type { ProviderId } from './types';
import type { ByokFailureReason } from './byok-validate';

export const PROVIDER_LABEL: Record<ProviderId, string> = { gemini: 'Gemini', openai: 'OpenAI', anthropic: 'Anthropic' };
export function byokFailureMessage(reason: ByokFailureReason, providerLabel: string): string {
  const copy: Record<ByokFailureReason, string> = {
    format: `키 형식을 확인해 주세요. ${providerLabel}에서 발급한 API 키를 다시 입력하세요.`,
    invalid: `유효하지 않은 키예요. ${providerLabel}에서 키를 확인하고 다시 입력하세요.`,
    forbidden: `이 키로 모델 목록을 볼 권한이 없어요. ${providerLabel} 계정의 권한을 확인하세요.`,
    rate_limited: '제공자의 요청 한도에 도달했어요. 잠시 뒤 다시 시도하세요.',
    unavailable: `지금 ${providerLabel}에 연결할 수 없어요. 잠시 뒤 다시 시도하세요.`,
  };
  return copy[reason];
}
function modelName({ providerId, model }: Pick<Selection, 'providerId' | 'model'>): string {
  return PROVIDER_MODELS[providerId].find(({ id }) => id === model)?.displayName ?? model;
}
/** BYOK → 서비스 키 동의 문구. 전송이 거절된 카드(D-06)와 계정 기본값 카드(Phase 9 BUG-02)가 함께 쓴다. */
export const REPLACEMENT_COPY = {
  title: (provider: string) => `선택한 ${provider} 키를 사용할 수 없어요`,
  none: '지금은 대신 보낼 수 있는 서비스 키 모델이 없어요. 설정에서 키를 확인하거나 다른 모델을 골라 주세요.',
  offer: (next: Selection) => `${modelName(next)} [서비스 키]로 대신 보낼 수 있어요. 이 경우 지갑 토큰이 차감돼요.`,
  offerOtherModel: (original: Pick<Selection, 'providerId' | 'model'>, next: Selection) =>
    `${modelName(original)} 모델은 서비스 키로 제공되지 않아요. ${modelName(next)} [서비스 키]로 대신 보낼 수 있고, 이 경우 지갑 토큰이 차감돼요.`,
  /** 누르면 막혔던 메시지가 바로 전송된다. */
  send: '서비스 키로 보내기 (지갑 토큰 차감)',
  /** 계정 기본값 카드: 보낼 메시지가 아직 없으므로 전송하지 않고 선택만 바꾼다. */
  continue: '서비스 키로 계속 (지갑 토큰 차감)',
  cancel: '취소',
  settings: '설정에서 키 확인',
} as const;
/** 계정 기본값을 그대로 쓸 수 없는 원인(DefaultFallbackReason)별 제목과 이유. */
export function fallbackCopy({ reason, original, requiresConsent }: DefaultFallback): { title: string; reason: string } {
  const provider = original ? PROVIDER_LABEL[original.providerId] : '';
  const model = original ? modelName(original) : '';
  const title = reason === 'not_set' ? FALLBACK_COPY.notSetTitle
    : !requiresConsent ? FALLBACK_COPY.bannerTitle
    : reason === 'byok_key_missing' ? REPLACEMENT_COPY.title(provider)
    : FALLBACK_COPY.consentTitle;
  const text: Record<DefaultFallbackReason, string> = {
    not_set: '지금은 시스템 기본 모델을 쓰고 있어요. 자주 쓰는 모델이 있으면 설정에서 기본 모델로 정할 수 있어요.',
    model_retired: requiresConsent
      ? '설정해 둔 기본 모델이 더 이상 제공되지 않아요.'
      : '설정해 둔 기본 모델을 더 이상 쓸 수 없어서 시스템 기본 모델로 바꿨어요.',
    byok_key_missing: `계정 기본 모델(${model})에 쓸 키가 없거나 키 확인에 실패했어요.`,
    byok_model_unavailable: `지금 등록된 ${provider} 키로는 계정 기본 모델(${model})을 쓸 수 없어요.`,
    load_failed: '계정 기본 모델을 불러오지 못했어요. 새로고침하면 원래 설정을 다시 확인해요.',
  };
  return { title, reason: text[reason] };
}
export const FALLBACK_COPY = {
  consentTitle: '계정 기본 모델을 사용할 수 없어요',
  bannerTitle: '기본 모델이 바뀌어 있어요',
  /** 아직 정한 적이 없는 계정(새 계정)에는 '바뀌었다'고 하지 않는다. */
  notSetTitle: '기본 모델을 아직 정하지 않았어요',
  pickOther: '다른 모델 고르기',
  fixLink: '설정에서 확인',
  dismiss: '닫기',
} as const;
/** 키 삭제 확인 창의 기본값 대체 안내. 삭제 버튼이 이 대체에 대한 동의를 겸한다(Phase 10 D-09). */
export function deleteImpactCopy(fallback: DefaultFallback): string {
  return `기본 모델이 ${modelName(fallback.suggested)} [서비스 키]로 바뀌어요. 이 모델을 쓰면 지갑 토큰이 차감돼요.`;
}
export const BYOK_COPY = {
  sectionHeading: '내 API 키',
  sectionBody: '제공자별로 키를 하나씩 등록할 수 있어요. 키 검증은 모델 목록 조회로 진행되며 생성 요금은 발생하지 않아요.',
  inputLabel: (provider: string) => `${provider} API 키`,
  inputPlaceholder: 'API 키를 붙여넣으세요',
  emptyHeading: '미등록',
  emptyBody: 'API 키를 등록하면 확인된 BYOK 모델이 모델 선택 목록에 나타나요.',
  loading: '키를 확인하는 중…',
  registrationSuccess: (provider: string, count: number) => `${provider} 키를 등록했어요. 사용 가능한 모델 ${count}개를 확인했어요.`,
  recheckSuccess: (provider: string, count: number) => `${provider} 키를 다시 확인했어요. 사용 가능한 모델 ${count}개를 확인했어요.`,
  noCatalogMatch: '키는 확인됐지만 현재 제공하는 모델은 없어요. 모델 목록이 업데이트되면 표시돼요.',
  deleteSuccess: (provider: string) => `${provider} 키를 삭제했어요.`,
  deleteReplacement: (model: string) => `기본 모델이 ${model} [서비스 키]로 바뀌었어요.`,
  replacementHelp: '키를 바꾸려면 기존 키를 삭제한 뒤 새 키를 등록하세요.',
  internalError: '처리하지 못했어요. 잠시 뒤 다시 시도하세요.',
} as const;
