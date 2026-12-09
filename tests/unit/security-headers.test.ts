import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/server/app.js';
import { JsonFileRepository } from '../../src/server/json-file-repository.js';

// Хранилище эти запросы не трогают: файл не создаётся
const repo = new JsonFileRepository(join(tmpdir(), 'library-security-headers-unused.json'));

describe('security headers of the API', () => {
  it('does not reveal the framework in the X-Powered-By header', async () => {
    const res = await request(createApp({ repo })).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('does not reveal the framework on an unknown api path', async () => {
    const res = await request(createApp({ repo })).get('/api/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});
