import { afterEach, describe, expect, it } from 'vitest';
import { ApiError } from '@/lib/api';
import { errorText, fieldErrorText } from '@/lib/error-text';

afterEach(() => { document.documentElement.lang = 'en'; });

describe('errorText', () => {
  const low = new ApiError('The next bid must be at least 500 ETB.', 400, 'BID_TOO_LOW');

  it('keeps the API’s own message on English pages', () => {
    expect(errorText(low)).toBe(low.message);
  });

  it('never shows English on Amharic pages, even for unknown codes', () => {
    document.documentElement.lang = 'am';
    const unknown = new ApiError('Brand new problem', 400, 'NEW_CODE');
    for (const text of [errorText(low), errorText(unknown), errorText(new Error('x')), fieldErrorText(unknown, 'Bad value')]) {
      expect(text).toMatch(/[\u1200-\u137F]/);
      expect(text).not.toMatch(/Brand|Bad value|must be/);
    }
  });
});
