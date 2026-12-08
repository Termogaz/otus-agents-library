import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Book } from '../../src/domain/index.js';
import { requestBookDraft } from '../../src/server/ai/book-draft.js';
import { createApp } from '../../src/server/app.js';
import { readCookie } from '../../src/server/auth/auth.js';
import { JsonFileRepository } from '../../src/server/json-file-repository.js';

// Границы ввода и error paths через HTTP (D-15, docs/test-matrix.md)

const bookInput = { title: 'Мастер и Маргарита', author: 'М. Булгаков', isbn: '978-5-17-090631-9' };
const MARKER = 'секретный-маркер-ошибки';

// Хранилище, которое падает непредвиденной ошибкой с текстом-маркером
class FailingRepository extends JsonFileRepository {
  override listBooks(): Promise<Book[]> {
    return Promise.reject(new Error(MARKER));
  }
}

let dir: string;
let app: ReturnType<typeof createApp>;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'library-boundaries-'));
  let seq = 0;
  app = createApp({
    repo: new JsonFileRepository(join(dir, 'library.json')),
    now: () => new Date('2026-10-17T10:00:00Z'),
    newId: () => `id${++seq}`,
  });
});

afterEach(async () => {
  vi.restoreAllMocks();
  await rm(dir, { recursive: true, force: true });
});

async function createBook(copies = 1): Promise<string> {
  const res = await request(app)
    .post('/api/books')
    .send({ ...bookInput, copies });
  expect(res.status).toBe(201);
  return res.body.id as string;
}

describe('text fields', () => {
  it('rejects a book title of 501 characters', async () => {
    const res = await request(app)
      .post('/api/books')
      .send({ ...bookInput, title: 'а'.repeat(501), copies: 1 });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('trims surrounding spaces before checking the length', async () => {
    const title = 'б'.repeat(500);
    const res = await request(app)
      .post('/api/books')
      .send({ ...bookInput, title: `  ${title}  `, copies: 1 });

    expect(res.status).toBe(201);
    expect(res.body.title).toBe(title);
  });

  it('rejects whitespace-only book and reader fields', async () => {
    const book = await request(app)
      .post('/api/books')
      .send({ ...bookInput, title: '   ', copies: 1 });
    const name = await request(app)
      .post('/api/readers')
      .send({ name: '   ', contact: 'a@example.com' });
    const contact = await request(app).post('/api/readers').send({ name: 'Анна', contact: '   ' });

    for (const res of [book, name, contact]) {
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
    }
  });
});

describe('copies', () => {
  it('rejects zero copies on create and on update', async () => {
    const created = await request(app)
      .post('/api/books')
      .send({ ...bookInput, copies: 0 });
    const bookId = await createBook(2);
    const updated = await request(app).patch(`/api/books/${bookId}`).send({ copies: 0 });

    for (const res of [created, updated]) {
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
    }
  });

  it('rejects one copy above the maximum', async () => {
    const res = await request(app)
      .post('/api/books')
      .send({ ...bookInput, copies: 10_001 });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });
});

describe('loan filters', () => {
  it('rejects empty loan filters', async () => {
    const byReader = await request(app).get('/api/loans?readerId=');
    const byBook = await request(app).get('/api/loans?bookId=');

    for (const res of [byReader, byBook]) {
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
    }
  });
});

describe('unexpected failures', () => {
  it('answers 500 INTERNAL_ERROR without the error text when storage fails unexpectedly', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const broken = createApp({ repo: new FailingRepository(join(dir, 'library.json')) });

    const res = await request(broken).get('/api/books');

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ code: 'INTERNAL_ERROR' });
    expect(res.text).not.toContain(MARKER);
    expect(log).toHaveBeenCalledTimes(1);
  });

  it('answers 500 without the file path when the data file cannot be read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    // Каталог на месте файла данных: чтение падает не с ENOENT, а другой ошибкой
    const path = join(dir, 'as-directory.json');
    await mkdir(path);
    const broken = createApp({ repo: new JsonFileRepository(path) });

    const res = await request(broken).get('/api/books');

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ code: 'INTERNAL_ERROR' });
    expect(res.text).not.toContain('as-directory');
  });
});

describe('session cookie header', () => {
  it('ignores a cookie pair without an equals sign', () => {
    expect(readCookie('library_sessionx; theme=dark', 'library_session')).toBeUndefined();
  });

  it('treats an empty session cookie as missing', () => {
    expect(readCookie('theme=dark; library_session=', 'library_session')).toBeUndefined();
  });
});

describe('AI model failures', () => {
  const deps = { apiKey: 'test-key', model: 'test-model', timeoutMs: 1000 };

  it('rejects with 502 AI_UPSTREAM_ERROR without the rejection text when the model call rejects with a non-error value', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetchImpl = vi.fn<typeof fetch>().mockRejectedValue(MARKER);

    await expect(requestBookDraft('описание', { ...deps, fetchImpl })).rejects.toMatchObject({
      status: 502,
      code: 'AI_UPSTREAM_ERROR',
    });
    const logged = log.mock.calls.flat().join(' ');
    expect(logged).toContain('неизвестная ошибка');
    expect(logged).not.toContain(MARKER);
  });

  it('rejects with 502 AI_BAD_RESPONSE when the model body has the wrong shape', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(JSON.stringify({ unexpected: true }), { status: 200 }));

    await expect(requestBookDraft('описание', { ...deps, fetchImpl })).rejects.toMatchObject({
      status: 502,
      code: 'AI_BAD_RESPONSE',
    });
  });
});
