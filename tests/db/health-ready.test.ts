import request from 'supertest';
import { describe, expect, it } from 'vitest';
import type { AppConfig } from '../../src/server/config.js';
import { buildApp } from '../../src/server/server.js';
import { requireTestUrls } from './support/db.js';

function configFor(databaseUrl: string): AppConfig {
  return {
    storage: 'postgres',
    databaseUrl,
    port: 3000,
    dataFile: 'unused.json',
    corsAllowedOrigins: new Set(),
    trustProxy: 0,
    ai: { model: 'deepseek-flash', dailyLimit: 20 },
  };
}

describe('GET /api/health/ready through buildApp', () => {
  it('reports ready through buildApp when the database answers', async () => {
    const { app, close } = buildApp(configFor(requireTestUrls().apiUrl));
    try {
      const res = await request(app).get('/api/health/ready');

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ status: 'ok' });
    } finally {
      await close();
    }
  });

  it('reports 503 without details through buildApp when the database is unreachable', async () => {
    // Порт 1 никто не слушает: соединение отклоняется сразу
    const { app, close } = buildApp(configFor('postgres://library_api:x@127.0.0.1:1/library_test'));
    try {
      const ready = await request(app).get('/api/health/ready');

      expect(ready.status).toBe(503);
      expect(ready.body).toEqual({ code: 'DB_UNAVAILABLE' });
      expect(ready.text).not.toContain('127.0.0.1');
      expect(ready.text).not.toContain('ECONNREFUSED');

      // Liveness от базы не зависит
      const health = await request(app).get('/api/health');
      expect(health.status).toBe(200);
    } finally {
      await close();
    }
  });
});
