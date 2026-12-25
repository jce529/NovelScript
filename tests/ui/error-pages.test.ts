import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('@/components/layout/site-header', () => ({ SiteHeader: () => React.createElement('header', { 'data-site-header': '1' }) }));

import NotFound from '@/app/not-found';
import AppError from '@/app/error';
import GlobalError from '@/app/global-error';
import { ErrorNotice } from '@/components/layout/error-notice';

const secret = Object.assign(new Error('invalid input syntax for type uuid'), { digest: 'DIGEST123' });
const text = (html: string) => html.replace(/<[^>]+>/g, ' ');

describe('공통 404 화면', () => {
  const html = renderToStaticMarkup(React.createElement(NotFound));

  it('한국어 안내와 홈·검색 버튼이 있다', () => {
    expect(html).toContain('페이지를 찾을 수 없어요');
    expect(html).toMatch(/<a[^>]*href="\/"[^>]*>홈으로 가기<\/a>/);
    expect(html).toMatch(/<a[^>]*href="\/search"[^>]*>작품 검색하기<\/a>/);
  });

  it('관리자 화면이나 권한이 있다는 힌트가 없다', () => {
    expect(html).not.toMatch(/관리자|권한|로그인|admin/i);
  });
});

describe('공통 오류 화면', () => {
  it.each([
    ['error', AppError, '화면을 불러오지 못했어요'],
    ['global-error', GlobalError, 'NovelScript를 열지 못했어요'],
  ] as const)('%s: 안내와 버튼만 보이고 오류 내용은 안 보인다', (_name, Screen, title) => {
    const html = renderToStaticMarkup(React.createElement(Screen, { error: secret, retry: vi.fn() }));
    expect(html).toContain(title);
    expect(html).toContain('다시 시도');
    expect(html).toMatch(/<a[^>]*href="\/"[^>]*>홈으로 가기<\/a>/);
    expect(html).not.toContain(secret.message);
    expect(html).not.toContain(secret.digest);
    expect(text(html).replaceAll('NovelScript', '')).not.toMatch(/[A-Za-z]/);
  });

  it('global-error는 html과 body를 직접 그린다', () => {
    const html = renderToStaticMarkup(React.createElement(GlobalError, { error: secret, retry: vi.fn() }));
    expect(html).toMatch(/^<html lang="ko"/);
    expect(html).toContain('<body');
  });

  it('다시 시도를 누르면 retry를 부른다', () => {
    const retry = vi.fn();
    const buttons: Array<() => void> = [];
    const walk = (node: React.ReactNode): void => React.Children.forEach(node, (child) => {
      if (!React.isValidElement<{ onClick?: () => void; children?: React.ReactNode }>(child)) return;
      if (child.props.onClick) buttons.push(child.props.onClick);
      walk(child.props.children);
    });
    walk(ErrorNotice({ title: 't', retry }));
    expect(buttons).toHaveLength(1);
    buttons[0]();
    expect(retry).toHaveBeenCalledOnce();
  });
});
