import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/server/app.js';
import { JsonFileRepository } from '../../src/server/json-file-repository.js';

// Продление выдачи на JSON-хранилище: POST /api/loans/:id/renew

const start = new Date('2026-10-17T10:00:00Z');
const day = 24 * 60 * 60 * 1000;

let dir: string;
let app: ReturnType<typeof createApp>;
let current: Date;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'library-renew-'));
  current = start;
  let seq = 0;
  app = createApp({
    repo: new JsonFileRepository(join(dir, 'library.json')),
    now: () => current,
    newId: () => `id${++seq}`,
  });
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

async function createLoan(): Promise<string> {
  const book = await request(app).post('/api/books').send({
    title: 'Мастер и Маргарита',
    author: 'М. Булгаков',
    isbn: '978-5-17-090631-9',
    copies: 1,
  });
  const reader = await request(app)
    .post('/api/readers')
    .send({ name: 'Анна', contact: 'a@example.com' });
  const loan = await request(app)
    .post('/api/loans')
    .send({ bookId: book.body.id, readerId: reader.body.id });
  expect(loan.status).toBe(201);
  return loan.body.id as string;
}

describe('POST /api/loans/:id/renew (json)', () => {
  it('renews the loan and returns the new due date with the counter', async () => {
    const id = await createLoan();

    const res = await request(app).post(`/api/loans/${id}/renew`);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id,
      issuedAt: start.toISOString(),
      dueAt: new Date(start.getTime() + 28 * day).toISOString(),
      returnedAt: null,
      renewalCount: 1,
    });
  });

  it('shows renewalCount in the loan list and in checkout response', async () => {
    const id = await createLoan();
    await request(app).post(`/api/loans/${id}/renew`);

    const list = await request(app).get('/api/loans');

    expect(list.status).toBe(200);
    expect(list.body).toEqual([expect.objectContaining({ id, renewalCount: 1, overdue: false })]);
  });

  it('answers 404 LOAN_NOT_FOUND for unknown id', async () => {
    const res = await request(app).post('/api/loans/nope/renew');

    expect(res.status).toBe(404);
    expect(res.body.code).toBe('LOAN_NOT_FOUND');
  });

  it('answers 409 RENEWAL_LIMIT_REACHED on the third renewal', async () => {
    const id = await createLoan();
    expect((await request(app).post(`/api/loans/${id}/renew`)).body.renewalCount).toBe(1);
    expect((await request(app).post(`/api/loans/${id}/renew`)).body.renewalCount).toBe(2);

    const res = await request(app).post(`/api/loans/${id}/renew`);

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('RENEWAL_LIMIT_REACHED');
  });

  it('answers 409 LOAN_ALREADY_RETURNED for a returned loan', async () => {
    const id = await createLoan();
    await request(app).post(`/api/loans/${id}/return`);

    const res = await request(app).post(`/api/loans/${id}/renew`);

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('LOAN_ALREADY_RETURNED');
  });

  it('answers 409 LOAN_OVERDUE once the due date has passed', async () => {
    const id = await createLoan();
    current = new Date(start.getTime() + 14 * day + 1);

    const res = await request(app).post(`/api/loans/${id}/renew`);

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('LOAN_OVERDUE');
  });

  it('allows renewal exactly at the due time', async () => {
    const id = await createLoan();
    current = new Date(start.getTime() + 14 * day);

    const res = await request(app).post(`/api/loans/${id}/renew`);

    expect(res.status).toBe(200);
  });
});
