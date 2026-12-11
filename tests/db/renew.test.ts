import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/server/app.js';
import { importJsonFile } from '../../src/server/postgres/import-json.js';
import { PostgresStorage } from '../../src/server/postgres/postgres-storage.js';
import { apiPool, asLibrarian, ownerPool, requireTestUrls, resetData } from './support/db.js';

const owner = ownerPool();
const api = apiPool();

beforeEach(async () => {
  await resetData(owner);
});

afterAll(async () => {
  await Promise.all([owner.end(), api.end()]);
});

const DAY_MS = 24 * 3600 * 1000;
const NOW = new Date('2026-03-01T10:00:00.000Z');
const DUE = new Date(NOW.getTime() + 14 * DAY_MS);

// Фикстуры идут напрямую через роль приложения, минуя маршруты
async function insertBookAndReader(): Promise<void> {
  await asLibrarian(api, async (c) => {
    await c.query(
      'insert into books (id, title, author, isbn, copies) values ($1, $2, $3, $4, $5)',
      ['b1', 'Книга b1', 'Автор', 'isbn-b1', 2],
    );
    await c.query('insert into readers (id, name, contact) values ($1, $2, $3)', [
      'r1',
      'Читатель r1',
      'r1@example.com',
    ]);
  });
}

// Выдача с заданным счётчиком; без renewalCount — вставка без колонки (умолчание миграции 005)
async function insertLoan(
  id: string,
  opts: { renewalCount?: number; returnedAt?: Date | null } = {},
): Promise<void> {
  const returnedAt = opts.returnedAt ?? null;
  await asLibrarian(api, (c) =>
    opts.renewalCount === undefined
      ? c.query(
          `insert into loans (id, book_id, reader_id, issued_at, due_at, returned_at)
           values ($1, 'b1', 'r1', $2, $3, $4)`,
          [id, NOW, DUE, returnedAt],
        )
      : c.query(
          `insert into loans (id, book_id, reader_id, issued_at, due_at, returned_at, renewal_count)
           values ($1, 'b1', 'r1', $2, $3, $4, $5)`,
          [id, NOW, DUE, returnedAt, opts.renewalCount],
        ),
  );
}

// Часы можно двигать: так проверяются просрочка и граница dueAt
function scenarioApp() {
  const clock = { now: NOW };
  const app = createApp({
    storage: new PostgresStorage(api),
    now: () => clock.now,
    newId: () => 'unused',
  });
  return { app, clock };
}

async function storedCount(id: string): Promise<number | undefined> {
  const { rows } = await owner.query<{ n: number }>(
    'select renewal_count as n from loans where id = $1',
    [id],
  );
  return rows[0]?.n;
}

// Третье соединение держит блокировку строки выдачи, пока тест не отпустит её сам
async function holdLoanLock(id: string): Promise<pg.Client> {
  const holder = new pg.Client({ connectionString: requireTestUrls().apiUrl });
  await holder.connect();
  await holder.query('begin');
  await holder.query("select set_config('app.role', 'librarian', true)");
  await holder.query('select id from loans where id = $1 for update', [id]);
  return holder;
}

// Опрос pg_stat_activity без фиксированной паузы, с верхним пределом по времени
async function waitForTwoLockWaiters(): Promise<void> {
  const deadline = Date.now() + 5000;
  for (;;) {
    const { rows } = await api.query<{ n: number }>(
      `select count(*)::int as n from pg_stat_activity
       where datname = current_database() and wait_event_type = 'Lock'`,
    );
    if ((rows[0]?.n ?? 0) >= 2) return;
    if (Date.now() > deadline) throw new Error('продления не ждали блокировку выдачи');
    await new Promise((resolve) => setImmediate(resolve));
  }
}

describe('loan renewal on Postgres', () => {
  it('renews an active loan by 14 days from the current due date and stores the count', async () => {
    await insertBookAndReader();
    await insertLoan('l1', { renewalCount: 0 });
    const { app, clock } = scenarioApp();
    // Граница R1: продление ровно в момент срока разрешено, новый срок — от dueAt
    clock.now = DUE;

    const res = await request(app).post('/api/loans/l1/renew').send();

    expect(res.status).toBe(200);
    expect(res.body.renewalCount).toBe(1);
    expect(res.body.dueAt).toBe(new Date(DUE.getTime() + 14 * DAY_MS).toISOString());
    expect(await storedCount('l1')).toBe(1);
  });

  it('allows the second renewal and refuses the third with RENEWAL_LIMIT_REACHED', async () => {
    await insertBookAndReader();
    await insertLoan('l1', { renewalCount: 0 });
    const { app } = scenarioApp();

    expect((await request(app).post('/api/loans/l1/renew').send()).status).toBe(200);
    const second = await request(app).post('/api/loans/l1/renew').send();
    expect(second.status).toBe(200);
    expect(second.body.renewalCount).toBe(2);

    const third = await request(app).post('/api/loans/l1/renew').send();
    expect(third.status).toBe(409);
    expect(third.body.code).toBe('RENEWAL_LIMIT_REACHED');
    expect(await storedCount('l1')).toBe(2);
  });

  it('refuses renewal of an overdue loan with LOAN_OVERDUE', async () => {
    await insertBookAndReader();
    // Порядок R2: просрочка проверяется раньше лимита
    await insertLoan('l1', { renewalCount: 2 });
    const { app, clock } = scenarioApp();
    clock.now = new Date(DUE.getTime() + 1);

    const res = await request(app).post('/api/loans/l1/renew').send();

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('LOAN_OVERDUE');
    expect(await storedCount('l1')).toBe(2);
  });

  it('refuses renewal of a returned loan with LOAN_ALREADY_RETURNED', async () => {
    await insertBookAndReader();
    // Порядок R2: возврат проверяется раньше просрочки
    await insertLoan('l1', { renewalCount: 0, returnedAt: new Date(NOW.getTime() + DAY_MS) });
    const { app, clock } = scenarioApp();
    clock.now = new Date(DUE.getTime() + DAY_MS);

    const res = await request(app).post('/api/loans/l1/renew').send();

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('LOAN_ALREADY_RETURNED');
    expect(await storedCount('l1')).toBe(0);
  });

  it('answers 404 LOAN_NOT_FOUND for an unknown loan id', async () => {
    const { app } = scenarioApp();

    const res = await request(app).post('/api/loans/missing/renew').send();

    expect(res.status).toBe(404);
    expect(res.body.code).toBe('LOAN_NOT_FOUND');
  });

  it('lets only one of two concurrent renewals at the limit edge succeed', async () => {
    await insertBookAndReader();
    await insertLoan('l1', { renewalCount: 1 });
    const { app } = scenarioApp();

    const holder = await holdLoanLock('l1');
    try {
      const first = request(app).post('/api/loans/l1/renew').send().then();
      const second = request(app).post('/api/loans/l1/renew').send().then();
      await waitForTwoLockWaiters();
      await holder.query('commit');
      const responses = await Promise.all([first, second]);

      expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(responses.find((r) => r.status === 409)?.body.code).toBe('RENEWAL_LIMIT_REACHED');
      expect(await storedCount('l1')).toBe(2);
    } finally {
      await holder.query('rollback').catch(() => {});
      await holder.end();
    }
  });

  it('reads loans created before migration 005 with renewalCount 0', async () => {
    await insertBookAndReader();
    await insertLoan('l1');
    const { app } = scenarioApp();

    const res = await request(app).get('/api/loans');

    expect(res.status).toBe(200);
    const loan = (res.body as { id: string; renewalCount: number }[]).find((l) => l.id === 'l1');
    expect(loan?.renewalCount).toBe(0);
  });

  it('imports renewalCount from JSON and treats a missing field as 0', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'library-renew-import-'));
    try {
      const file = path.join(dir, 'library.json');
      const loan = {
        bookId: 'b1',
        readerId: 'r1',
        issuedAt: NOW.toISOString(),
        dueAt: DUE.toISOString(),
        returnedAt: null,
      };
      await writeFile(
        file,
        JSON.stringify({
          version: 1,
          books: [{ id: 'b1', title: 'Книга', author: 'Автор', isbn: 'isbn-b1', copies: 2 }],
          readers: [{ id: 'r1', name: 'Анна', contact: 'anna@example.com' }],
          loans: [
            { id: 'l-old', ...loan },
            { id: 'l-two', ...loan, renewalCount: 2 },
          ],
        }),
      );

      await importJsonFile(file, api);

      expect(await storedCount('l-old')).toBe(0);
      expect(await storedCount('l-two')).toBe(2);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
