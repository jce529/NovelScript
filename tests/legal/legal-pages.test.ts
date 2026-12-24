import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const nav = vi.hoisted(() => ({ path: '/' }));
vi.mock('next/navigation', () => ({ usePathname: () => nav.path }));
vi.mock('@/components/layout/site-header', () => ({ SiteHeader: () => null }));

import { LegalDocumentView } from '@/components/legal/legal-document-page';
import { SiteFooter } from '@/components/legal/site-footer';
import { SupportContent } from '@/components/legal/support-content';
import { SupportText } from '@/components/legal/support-text';
import { BUSINESS_INFO, businessLines, contactLines, type BusinessInfo } from '@/lib/legal/business-info';
import { PRIVACY, splitPending, TERMS, YOUTH } from '@/lib/legal/documents';
import { consentPath, isConsentExempt, isFooterVisible } from '@/lib/legal/routes';

const EMPTY = Object.fromEntries(Object.keys(BUSINESS_INFO).map((key) => [key, ''])) as unknown as BusinessInfo;
const SAMPLE: BusinessInfo = {
  ...EMPTY, companyName: '테스트상호', supportEmail: 'help@example.test', supportPhone: '02-000-0000', supportHours: '평일',
};

beforeEach(() => { nav.path = '/'; });

describe('하단 영역 표시 규칙', () => {
  it.each(['/', '/works/w1', '/works/w1/world-tree', '/ranking', '/library/owned', '/settings/account', '/login', '/signup', '/terms', '/support', '/write/start', '/studios'])(
    '%s에는 보인다', (path) => expect(isFooterVisible(path)).toBe(true));
  it.each(['/works/w1/chapters/c1', '/works/w1/chapters/c1/', '/studio', '/studio/w1/chapters/c1', '/admin/search', '/oauth/consent', '/auth/consent'])(
    '%s에서는 숨긴다', (path) => {
      expect(isFooterVisible(path)).toBe(false);
      nav.path = path;
      expect(renderToStaticMarkup(createElement(SiteFooter))).toBe('');
    });
});

describe('사업자 정보와 문의처', () => {
  it('빈 값은 줄째로 숨기고, 연락 수단 없이 운영시간만 있으면 문의처로 보지 않는다', () => {
    expect(businessLines(EMPTY)).toEqual([]);
    expect(contactLines({ ...EMPTY, supportHours: '평일', supportEmail: '  ' })).toEqual([]);
    expect(businessLines(SAMPLE)).toEqual([{ label: '상호', value: '테스트상호' }]);
    expect(contactLines(SAMPLE).map((line) => line.label)).toEqual(['메일', '전화', '운영시간']);
  });

  it('비어 있는 하단 영역에는 링크만 있고 빈 항목 이름이나 자리표시가 없다', () => {
    const html = renderToStaticMarkup(createElement(SiteFooter, { info: EMPTY }));
    for (const href of ['/terms', '/privacy', '/youth', '/support', '/support#report']) expect(html).toContain(`href="${href}"`);
    expect(html).not.toMatch(/mailto:|tel:/);
    expect(html.replace(/<[^>]+>/g, ' ')).not.toMatch(/대표자|사업자등록번호|통신판매업|문의처|\[/);
  });

  it('채운 값은 하단 영역과 고객센터에 나온다', () => {
    for (const html of [
      renderToStaticMarkup(createElement(SiteFooter, { info: SAMPLE })),
      renderToStaticMarkup(createElement(SupportContent, { info: SAMPLE })),
    ]) expect(html).toContain('mailto:help@example.test');
  });

  it('문의처가 없으면 고객센터가 준비 중임을 알린다', () => {
    const html = renderToStaticMarkup(createElement(SupportContent, { info: EMPTY }));
    expect(html).toContain('문의 창구를 준비하고 있어요');
    expect(html).not.toMatch(/mailto:|tel:/);
    expect(html).toContain('id="report"');
  });
});

describe('정책 문서', () => {
  it.each([TERMS, PRIVACY, YOUTH])('$title: 초안임을 밝히고 미정 값을 그대로 노출하지 않는다', (document) => {
    const html = renderToStaticMarkup(createElement(LegalDocumentView, { document }));
    expect(html).toContain('확정 전 초안이에요');
    expect(html).toContain('법률 검토를 받지 않았어요');
    expect(html).toContain('미정</mark>');
    expect(html).not.toMatch(/\[[^\]]*[가-힣][^\]]*\]/);
    expect(html).toMatch(new RegExp(`aria-current="page"[^>]*href="${document.path}"|href="${document.path}"[^>]*aria-current="page"`));
  });

  it('약관은 초안 11개 조항을 담고 내부 메모는 담지 않는다', () => {
    expect(TERMS.sections).toHaveLength(11);
    expect(JSON.stringify(TERMS)).not.toMatch(/억지력|회수 가능성|자문/);
  });

  it('미정 숫자는 숫자와 함께, 값이 없으면 미정으로만 표시한다', () => {
    expect(splitPending('최대 [14일], [시행일].')).toEqual([
      { kind: 'text', text: '최대 ' }, { kind: 'pending', text: '14일(미정)' }, { kind: 'text', text: ', ' },
      { kind: 'pending', text: '미정' }, { kind: 'text', text: '.' },
    ]);
  });
});

describe('문의 안내 연결', () => {
  it.each(['문의가 필요하면 고객센터를 이용해 주세요', '계속되면 문의해 주세요.', '계속되면 문의해주세요.'])('"%s"를 고객센터로 잇는다', (text) => {
    const html = renderToStaticMarkup(createElement(SupportText, null, text));
    expect(html).toContain('href="/support"');
    expect(html.replace(/<[^>]+>/g, '')).toBe(text);
  });

  it('작성 중인 화면에서는 새 탭으로 열고, 관련 없는 문구는 그대로 둔다', () => {
    expect(renderToStaticMarkup(createElement(SupportText, { newTab: true } as never, '문의해 주세요'))).toContain('target="_blank"');
    expect(renderToStaticMarkup(createElement(SupportText, null, '다시 시도해 주세요'))).toBe('다시 시도해 주세요');
  });
});

describe('동의 화면 경로', () => {
  it('정책 문서와 로그인 절차는 동의 전에도 열린다', () => {
    for (const path of ['/terms', '/privacy', '/youth', '/support', '/login', '/auth/reset-password', '/auth/consent']) expect(isConsentExempt(path)).toBe(true);
    for (const path of ['/', '/studio/w1', '/works/w1/chapters/c1', '/oauth/consent?authorization_id=a']) expect(isConsentExempt(path)).toBe(false);
  });
  it('돌아갈 주소를 보존한다', () => {
    expect(consentPath('/')).toBe('/auth/consent');
    expect(consentPath('/ranking?sub=hall')).toBe('/auth/consent?next=%2Franking%3Fsub%3Dhall');
  });
});
