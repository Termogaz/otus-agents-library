import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, errorMessage } from '../../src/client/api.js';
import { liveErrorMessage, renewLoan } from '../../src/client-v2/api/live-client.js';
import { loadErrorCodes } from '../support/api-spec.js';

// Коды старого клиента: их тексты заморожены вместе с src/client (D-12) и проверяются другими спеками
const OLD_CODES = [
  'NO_FREE_COPIES',
  'LOAN_LIMIT_REACHED',
  'LOAN_ALREADY_RETURNED',
  'VALIDATION_ERROR',
  'BOOK_NOT_FOUND',
  'READER_NOT_FOUND',
  'LOAN_NOT_FOUND',
  'INTERNAL_ERROR',
];

const spec = loadErrorCodes();

describe('liveErrorMessage', () => {
  it('has a UI text for every error code of the spec', () => {
    for (const { code } of spec.filter((entry) => entry.code !== 'INTERNAL_ERROR')) {
      expect(liveErrorMessage(new ApiError(code)), code).not.toBe('Ошибка сервера');
    }
  });

  it('uses the text of the spec column for every error code', () => {
    for (const { code, uiText } of spec) {
      expect(liveErrorMessage(new ApiError(code)), code).toBe(uiText);
    }
  });

  it('keeps the texts of the old client', () => {
    for (const code of OLD_CODES) {
      expect(liveErrorMessage(new ApiError(code)), code).toBe(errorMessage(new ApiError(code)));
    }
  });

  it('reports a network failure as server unavailable', () => {
    expect(liveErrorMessage(new TypeError('Failed to fetch'))).toBe('Сервер недоступен');
  });

  it('falls back to a generic text for an unknown code', () => {
    expect(liveErrorMessage(new ApiError('SOMETHING_NEW'))).toBe('Ошибка сервера');
  });

  it('has the contract texts for renewal refusals', () => {
    expect(liveErrorMessage(new ApiError('LOAN_OVERDUE'))).toBe(
      'Просроченную выдачу продлить нельзя. Сначала примите возврат',
    );
    expect(liveErrorMessage(new ApiError('RENEWAL_LIMIT_REACHED'))).toBe(
      'Лимит продлений исчерпан: выдачу можно продлить не больше 2 раз',
    );
    expect(liveErrorMessage(new ApiError('LOAN_ALREADY_RETURNED'))).toBe('Книга уже возвращена');
    expect(liveErrorMessage(new ApiError('LOAN_NOT_FOUND'))).toBe('Выдача не найдена');
  });
});

describe('renewLoan', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('posts to the renew route with an encoded id and returns the response as is', async () => {
    const loan = { id: 'l/1', dueAt: '2026-11-28T10:00:00.000Z', renewalCount: 1 };
    const fetchStub = vi.fn(async () => Response.json(loan));
    vi.stubGlobal('fetch', fetchStub);

    expect(await renewLoan('l/1')).toEqual(loan);

    expect(fetchStub).toHaveBeenCalledWith('/api/loans/l%2F1/renew', {
      method: 'POST',
      headers: undefined,
      body: undefined,
    });
  });

  it('throws ApiError with the code of a 409 refusal', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ code: 'RENEWAL_LIMIT_REACHED' }, { status: 409 })),
    );

    await expect(renewLoan('l1')).rejects.toMatchObject({ code: 'RENEWAL_LIMIT_REACHED' });
  });

  it('throws INTERNAL_ERROR when the error body is unreadable', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('oops', { status: 500 })),
    );

    await expect(renewLoan('l1')).rejects.toMatchObject({ code: 'INTERNAL_ERROR' });
  });
});
