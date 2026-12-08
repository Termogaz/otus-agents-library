import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, type AppDeps } from '../../src/server/app.js';
import { JsonFileRepository } from '../../src/server/json-file-repository.js';
import { buildApp } from '../../src/server/server.js';

type LogEntry = {
  time: string;
  method: string;
  path: string;
  status: number;
  durationMs: number;
  errorCode?: string;
};

const FIXED_NOW = new Date('2026-03-04T05:06:07.000Z');

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'library-request-log-'));
});

afterEach(() => {
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

// Приложение со сборщиком строк лога; часы фиксированы, чтобы проверять поле time
function makeApp(extra: Pick<AppDeps, 'readiness' | 'requestLog'> = {}) {
  const lines: string[] = [];
  const app = createApp({
    repo: new JsonFileRepository(join(dir, 'library.json')),
    now: () => FIXED_NOW,
    requestLog: (line) => lines.push(line),
    ...extra,
  });
  return { app, lines };
}

function entries(lines: string[]): LogEntry[] {
  return lines.map((line) => JSON.parse(line) as LogEntry);
}

describe('request log', () => {
  it('writes one JSON line per request with time, method, path, status and durationMs', async () => {
    const { app, lines } = makeApp();

    await request(app).get('/api/books');

    expect(lines).toHaveLength(1);
    const [entry] = entries(lines);
    expect(entry).toMatchObject({
      time: '2026-03-04T05:06:07.000Z',
      method: 'GET',
      path: '/api/books',
      status: 200,
    });
    expect(entry?.durationMs).toBeGreaterThanOrEqual(0);
    expect(entry).not.toHaveProperty('errorCode');
  });

  it('drops the query string from the path', async () => {
    const { app, lines } = makeApp();

    await request(app).get('/api/loans?readerId=r1&token=secret');

    expect(entries(lines)[0]?.path).toBe('/api/loans');
    for (const leak of ['token', 'secret', 'readerId']) expect(lines[0]).not.toContain(leak);
  });

  it('never writes cookies, authorization or bodies', async () => {
    const { app, lines } = makeApp();

    await request(app)
      .post('/api/books')
      .set('Cookie', 'library_session=abc123')
      .set('Authorization', 'Bearer xyz789')
      .send({ title: 'Тайная книга', author: 'Автор', isbn: '123', copies: 1 });

    expect(lines).toHaveLength(1);
    for (const leak of ['abc123', 'xyz789', 'Тайная', 'library_session']) {
      expect(lines[0]).not.toContain(leak);
    }
  });

  it('adds errorCode for 4xx answers', async () => {
    const { app, lines } = makeApp();

    await request(app).get('/api/books/missing');
    await request(app).post('/api/books').set('Content-Type', 'application/json').send('{broken');

    expect(entries(lines)).toMatchObject([
      { status: 404, errorCode: 'BOOK_NOT_FOUND' },
      { status: 400, errorCode: 'INVALID_JSON' },
    ]);
  });

  it('logs a 403 from the origin check', async () => {
    const { app, lines } = makeApp();

    await request(app)
      .post('/api/books')
      .set('Origin', 'https://evil.example')
      .send({ title: 'a', author: 'b', isbn: 'c', copies: 1 });

    expect(entries(lines)).toMatchObject([{ status: 403, errorCode: 'ORIGIN_NOT_ALLOWED' }]);
  });

  it('skips successful health and readiness requests', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { app, lines } = makeApp({ readiness: async () => undefined });

    await request(app).get('/api/health');
    await request(app).get('/api/health/ready');

    expect(lines).toEqual([]);

    // Отказ readiness в лог попадает: по нему видно, что база недоступна
    const failing = makeApp({ readiness: () => Promise.reject(new Error('down')) });
    await request(failing.app).get('/api/health/ready');

    expect(entries(failing.lines)).toMatchObject([
      { path: '/api/health/ready', status: 503, errorCode: 'DB_UNAVAILABLE' },
    ]);
  });

  it('keeps every line whole under parallel requests', async () => {
    const write = vi.fn<(line: string) => void>();
    const { app } = makeApp({ requestLog: write });

    await Promise.all(Array.from({ length: 20 }, () => request(app).get('/api/books')));

    expect(write).toHaveBeenCalledTimes(20);
    for (const [line] of write.mock.calls) {
      expect(line).not.toContain('\n');
      expect(JSON.parse(line)).toMatchObject({ method: 'GET', path: '/api/books', status: 200 });
    }
  });

  it('writes request lines to stdout in buildApp', async () => {
    const chunks: string[] = [];
    const { app, close } = buildApp({
      storage: 'json',
      port: 3000,
      dataFile: join(dir, 'library.json'),
      corsAllowedOrigins: new Set(),
      trustProxy: 0,
      ai: { model: 'deepseek-flash', dailyLimit: 20 },
    });
    try {
      // Spy ставится после сборки: пишем только то, что уходит в stdout во время запроса
      vi.spyOn(process.stdout, 'write').mockImplementation((chunk: string | Uint8Array) => {
        chunks.push(String(chunk));
        return true;
      });
      await request(app).get('/api/books');
    } finally {
      vi.restoreAllMocks();
      await close();
    }

    const logged = chunks.filter((chunk) => chunk.includes('"path":"/api/books"'));
    expect(logged).toHaveLength(1);
    expect(JSON.parse(logged[0] ?? '')).toMatchObject({ method: 'GET', path: '/api/books' });
  });
});
