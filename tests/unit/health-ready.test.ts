import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import type pg from 'pg';
import { createApp } from '../../src/server/app.js';
import type { AuthStore } from '../../src/server/auth/auth.js';
import { PostgresStorage } from '../../src/server/postgres/postgres-storage.js';
import type { LibraryRepository } from '../../src/server/repository.js';

// Хранилище readiness не трогает: репозиторий-пустышка
const repo = {} as LibraryRepository;

// Учётки в памяти: сессии нет ни у кого
const store: AuthStore = {
  findUserForLogin: async () => undefined,
  createSession: async () => undefined,
  deleteSession: async () => undefined,
  resolveSession: async () => undefined,
  createUser: () => Promise.reject(new Error('не используется')),
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('GET /api/health/ready', () => {
  it('answers 200 with status ok when the readiness probe resolves', async () => {
    const res = await request(createApp({ repo, readiness: async () => undefined })).get(
      '/api/health/ready',
    );

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('answers 503 DB_UNAVAILABLE without error details when the probe rejects', async () => {
    // Подробности сбоя уходят во внутренний лог, в ответ их быть не должно
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const secret = 'password authentication failed for user library_api host 10.0.0.5';
    const res = await request(
      createApp({
        repo,
        readiness: () => Promise.reject(new Error(secret)),
      }),
    ).get('/api/health/ready');

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ code: 'DB_UNAVAILABLE' });
    for (const leak of ['password', 'library_api', '10.0.0.5', 'at ']) {
      expect(res.text).not.toContain(leak);
    }
  });

  it('answers 200 when no readiness probe is configured', async () => {
    const res = await request(createApp({ repo })).get('/api/health/ready');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('needs neither cookie nor Origin', async () => {
    const res = await request(createApp({ repo, auth: { store } })).get('/api/health/ready');

    expect(res.status).toBe(200);
  });

  it('forbids caching of the readiness answer', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const ok = await request(createApp({ repo, readiness: async () => undefined })).get(
      '/api/health/ready',
    );
    const failed = await request(
      createApp({ repo, readiness: () => Promise.reject(new Error('down')) }),
    ).get('/api/health/ready');

    expect(ok.headers['cache-control']).toBe('no-store');
    expect(failed.headers['cache-control']).toBe('no-store');
  });
});

// Заглушка пула: только метод query, остальное PostgresStorage.ping не использует
function poolWith(query: (sql: string) => Promise<unknown>): pg.Pool {
  return { query } as unknown as pg.Pool;
}

describe('PostgresStorage.ping', () => {
  it('resolves ping when select 1 succeeds', async () => {
    const query = vi.fn(async (_sql: string) => ({ rows: [{ '?column?': 1 }] }));

    await expect(new PostgresStorage(poolWith(query)).ping()).resolves.toBeUndefined();

    expect(query).toHaveBeenCalledWith('select 1');
  });

  it('rejects ping when the database does not answer in time', async () => {
    // Запрос не завершается никогда: ping обязан отклониться по таймауту
    const storage = new PostgresStorage(poolWith(() => new Promise<never>(() => undefined)));
    const started = Date.now();

    await expect(storage.ping(50)).rejects.toThrow('ping timeout');

    expect(Date.now() - started).toBeLessThan(1000);
  });
});
