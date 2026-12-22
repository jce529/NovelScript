import { KB_CATEGORIES, type KbCategory } from '@/lib/kb/categories';
import type { DocumentProposal } from '@/lib/ai/prompt';

export interface ParsedChatResponse {
  reply: string;
  draft: string | null;
  proposal: DocumentProposal | null;
}

/** BUG-06: a [DRAFT]/[DOCUMENT] tag opens a block only at the start of a line or right after a closing tag.
 * Tags the model merely mentions mid-sentence stay reply text. */
const DRAFT_BLOCK = /(?:^|\[\/(?:REPLY|DOCUMENT)\])[ \t]*\[DRAFT\]([\s\S]*?)\[\/DRAFT\]/m;
const DOCUMENT_BLOCK = /(?:^|\[\/(?:REPLY|DRAFT)\])[ \t]*\[DOCUMENT\]([\s\S]*?)\[\/DOCUMENT\]/m;
/** Ends at [/REPLY], at the next block when [/REPLY] is missing, or at the end of the text. */
const REPLY_BLOCK = /\[REPLY\]([\s\S]*?)(?:\[\/REPLY\]|^[ \t]*\[(?:DRAFT|DOCUMENT)\]|(?![\s\S]))/m;

/** Parses the chat response protocol, dropping malformed document blocks. */
export function parseChatResponse(raw: string): ParsedChatResponse {
  const replyMatch = raw.match(REPLY_BLOCK);
  const reply = (replyMatch ? replyMatch[1] : raw).trim();
  const draftMatch = raw.match(DRAFT_BLOCK);
  const draft = draftMatch ? draftMatch[1].trim() || null : null;
  const docMatch = raw.match(DOCUMENT_BLOCK);
  let proposal: DocumentProposal | null = null;
  if (docMatch) {
    const block = docMatch[1];
    const category = block.match(/카테고리:\s*(.+)/)?.[1]?.trim();
    const name = block.match(/이름:\s*(.+)/)?.[1]?.trim();
    const content = block.match(/내용:\s*([\s\S]*)/)?.[1]?.trim();
    if (category && name && content && KB_CATEGORIES.includes(category as KbCategory)) {
      proposal = { category: category as KbCategory, name, content };
    }
  }
  return { reply, draft, proposal };
}
