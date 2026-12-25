import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/app/author/[authorId]/actions', () => ({ toggleAuthorSubscriptionAction: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }));
vi.mock('@/components/layout/site-header', () => ({ SiteHeader: () => null }));

import { AiPanelNotice } from '@/app/studio/[workId]/chapters/[chapterId]/ai-panel/AiPanelNotice';
import { SERIES_PAGE_COPY } from '@/app/series/series-list-content';
import {
  AuthorSubscribeButton, authorSubscriptionState, beginAuthorSubscription, settleAuthorSubscription,
} from '@/components/author/author-subscribe-button';
import { CHAT_COPY } from '@/lib/ai/chat-result';

describe('없는 기능을 되는 것처럼 안내하지 않는다 (A-12)', () => {
  it('유료연재 설명에 대여가 없다', () => {
    expect(SERIES_PAGE_COPY.paid.description).toBe('앞부분은 무료로 읽고, 이후 회차는 소장해서 읽는 작품이에요.');
  });

  it('작가 구독 정지 안내가 고객센터로 이어진다', () => {
    const state = settleAuthorSubscription(beginAuthorSubscription(authorSubscriptionState(false, 1)), {
      ok: false, code: 'write_suspended', error: '',
    });
    const html = renderToStaticMarkup(createElement(AuthorSubscribeButton, {
      authorId: 'a1', loggedIn: true, isSelf: false, state, setState: () => {},
    }));
    expect(html).toMatch(/role="alert"[\s\S]*href="\/support"[^>]*>고객센터/);
  });

  it('AI 오류 안내가 새 탭의 고객센터로 이어진다', () => {
    const html = renderToStaticMarkup(createElement(AiPanelNotice, {
      id: 'n', disabled: false,
      notice: {
        variant: 'error', title: CHAT_COPY.config, body: null, meta: null, reasonLine: null,
        retryable: false, removeUserTurn: false, restoreInput: false, refreshBalance: false,
      },
    }));
    expect(html).toMatch(/href="\/support"[^>]*target="_blank"|target="_blank"[^>]*href="\/support"/);
  });

  it('화면 밖으로 내보내지 않는 구독 목록·연결 실패 토스트도 고객센터를 쓴다', () => {
    expect(readFileSync('components/reader/library-subscriptions-list.tsx', 'utf8')).toContain('<SupportText>{message}</SupportText>');
    for (const file of ['IdentityLinkButtons', 'LinkResultToast']) {
      expect(readFileSync(`components/account/${file}.tsx`, 'utf8')).toMatch(/LINK_TOAST_COPY\.failed, \{ action: \{ label: '고객센터'.*SUPPORT_PATH/);
    }
  });
});
