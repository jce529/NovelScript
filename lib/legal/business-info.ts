/**
 * 사업자 정보와 문의처를 적는 유일한 곳. 빈 값('')은 화면에서 줄째로 숨긴다.
 * 확인되지 않은 값이나 예시 값을 넣지 않는다. 여기 적은 값은 누구나 보는 화면에 나온다.
 */
export interface BusinessInfo {
  companyName: string;
  representative: string;
  businessNumber: string;
  mailOrderNumber: string;
  address: string;
  supportEmail: string;
  supportPhone: string;
  supportHours: string;
}

export const BUSINESS_INFO: BusinessInfo = {
  companyName: '',
  representative: '',
  businessNumber: '',
  mailOrderNumber: '',
  address: '',
  supportEmail: '',
  supportPhone: '',
  supportHours: '',
};

export interface InfoLine {
  label: string;
  value: string;
  href?: string;
}

function filled(lines: InfoLine[]): InfoLine[] {
  return lines.map((line) => ({ ...line, value: line.value.trim() })).filter((line) => line.value !== '');
}

export function businessLines(info: BusinessInfo = BUSINESS_INFO): InfoLine[] {
  return filled([
    { label: '상호', value: info.companyName },
    { label: '대표자', value: info.representative },
    { label: '사업자등록번호', value: info.businessNumber },
    { label: '통신판매업 신고', value: info.mailOrderNumber },
    { label: '주소', value: info.address },
  ]);
}

/** 운영시간만 있으면 연락할 방법이 없으므로 문의처로 보지 않는다. */
export function contactLines(info: BusinessInfo = BUSINESS_INFO): InfoLine[] {
  const channels = filled([
    { label: '메일', value: info.supportEmail, href: `mailto:${info.supportEmail.trim()}` },
    { label: '전화', value: info.supportPhone, href: `tel:${info.supportPhone.replace(/[^\d+]/g, '')}` },
  ]);
  if (channels.length === 0) return [];
  return [...channels, ...filled([{ label: '운영시간', value: info.supportHours }])];
}
