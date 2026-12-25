import { describe, expect, it } from 'vitest';
import { isUuid } from '@/lib/uuid';

describe('isUuid', () => {
  it.each(['3f1c3a6b-718a-4ffe-ac8e-ad742bb798b4', '3F1C3A6B-718A-4FFE-AC8E-AD742BB798B4', '00000000-0000-0000-0000-000000000000'])(
    'DB가 받는 형식은 통과한다: %s', (value) => expect(isUuid(value)).toBe(true));

  it.each([
    '', 'abc', '1', 'undefined', '%EC%9E%91%ED%92%88',
    '3f1c3a6b-718a-4ffe-ac8e-ad742bb798b', '3f1c3a6b-718a-4ffe-ac8e-ad742bb798b44', '3f1c3a6b-718a-4ffe-ac8e-ad742bb798bg',
    '3f1c3a6b718a4ffeac8ead742bb798b4', ' 3f1c3a6b-718a-4ffe-ac8e-ad742bb798b4', '3f1c3a6b-718a-4ffe-ac8e-ad742bb798b4\n',
    null, undefined, 1, ['3f1c3a6b-718a-4ffe-ac8e-ad742bb798b4'],
  ])('형식이 다르면 막는다: %j', (value) => expect(isUuid(value)).toBe(false));
});
