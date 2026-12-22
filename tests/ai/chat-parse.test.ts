import { describe, expect, it } from 'vitest';
import { parseChatResponse } from '@/lib/ai/chat-parse';

// Phase 4 BUG-06: a protocol tag merely mentioned inside the reply text must not open a block.
const MENTION = '한 번의 응답에 본문 초안([DRAFT])과 설정 문서([DOCUMENT])를 동시에 제안할 수 없습니다.';
const DOCUMENT = '[DOCUMENT]\n카테고리: 인물\n이름: 강서한\n내용:\n# 강서한\n등대지기\n[/DOCUMENT]';
const PROPOSAL = { category: '인물', name: '강서한', content: '# 강서한\n등대지기' };

describe('parseChatResponse — tags mentioned inside the reply (BUG-06)', () => {
  it('keeps the whole reply and takes only the real draft block', () => {
    expect(parseChatResponse(`[REPLY]\n${MENTION}\n[/REPLY]\n\n[DRAFT]\n밀서를 내밀었다.\n[/DRAFT]`))
      .toEqual({ reply: MENTION, draft: '밀서를 내밀었다.', proposal: null });
  });

  it('keeps the whole reply and takes only the real document block', () => {
    expect(parseChatResponse(`[REPLY]\n${MENTION}\n[/REPLY]\n\n${DOCUMENT}`))
      .toEqual({ reply: MENTION, draft: null, proposal: PROPOSAL });
  });

  it('offers no draft or document when the tags are only mentioned', () => {
    expect(parseChatResponse(`[REPLY]\n${MENTION}\n[/REPLY]`)).toEqual({ reply: MENTION, draft: null, proposal: null });
  });

  it('handles the mention when the model omits [/REPLY]', () => {
    expect(parseChatResponse(`[REPLY]\n${MENTION}\n[DRAFT]\n밀서를 내밀었다.\n[/DRAFT]`))
      .toEqual({ reply: MENTION, draft: '밀서를 내밀었다.', proposal: null });
  });
});

describe('parseChatResponse — accepted block layouts', () => {
  it.each([
    ['same line as [/REPLY]', '[REPLY]네[/REPLY][DRAFT]본문[/DRAFT]'],
    ['space after [/REPLY]', '[REPLY]네[/REPLY] [DRAFT]본문[/DRAFT]'],
    ['indented tag', '[REPLY]\n네\n[/REPLY]\n  [DRAFT]\n본문\n  [/DRAFT]'],
    ['CRLF line endings', '[REPLY]\r\n네\r\n[/REPLY]\r\n[DRAFT]\r\n본문\r\n[/DRAFT]'],
    ['no [/REPLY]', '[REPLY]\n네\n[DRAFT]\n본문\n[/DRAFT]'],
  ])('%s', (_label, raw) => {
    expect(parseChatResponse(raw)).toEqual({ reply: '네', draft: '본문', proposal: null });
  });

  it('keeps every line of a multi-line reply that has no [/REPLY]', () => {
    expect(parseChatResponse('[REPLY]\n첫 줄\n\n둘째 줄').reply).toBe('첫 줄\n\n둘째 줄');
  });

  it('parses a document-only response', () => {
    expect(parseChatResponse(DOCUMENT).proposal).toEqual(PROPOSAL);
  });
});
