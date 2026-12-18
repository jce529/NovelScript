/**
 * Phase 09 BUG-04 / PROV-02·03: official provider endpoints, pinned on every SDK client.
 * Without an explicit base URL the SDKs fall back to OPENAI_BASE_URL / ANTHROPIC_BASE_URL /
 * GOOGLE_GEMINI_BASE_URL, which would send service keys, BYOK keys and manuscripts to whatever
 * host those variables name.
 */
export const OPENAI_BASE_URL = 'https://api.openai.com/v1';
export const ANTHROPIC_BASE_URL = 'https://api.anthropic.com';
export const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/';
