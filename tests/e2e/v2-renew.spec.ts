import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import type { BookView, LoanView, ReaderView } from '../../src/client/api';
import { stubLists } from './fake-api';

// Продление выдачи в /v2/ (R8): первые три сценария идут по настоящему API и своим данным,
// просрочку за время теста на настоящем сервере не получить, поэтому её отказ подменён через page.route.

test.use({ viewport: { width: 1280, height: 800 } });

const RENEW_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;

type Created = { id: string };
type CreatedLoan = Created & { dueAt: string };

async function createBook(request: APIRequestContext, title: string) {
  const response = await request.post('/api/books', {
    data: { title, author: 'М. Булгаков', isbn: '978-5-17-090631-9', copies: 1 },
  });
  expect(response.ok()).toBe(true);
  return (await response.json()) as Created;
}

async function createReader(request: APIRequestContext, name: string) {
  const response = await request.post('/api/readers', {
    data: { name, contact: 'reader@example.com' },
  });
  expect(response.ok()).toBe(true);
  return (await response.json()) as Created;
}

async function createLoan(request: APIRequestContext, bookId: string, readerId: string) {
  const response = await request.post('/api/loans', { data: { bookId, readerId } });
  expect(response.ok()).toBe(true);
  return (await response.json()) as CreatedLoan;
}

// Дата как в интерфейсе: ДД.ММ.ГГГГ по локальному времени браузера
function formatDue(dueAt: string, addDays: number): string {
  const date = new Date(Date.parse(dueAt) + addDays * DAY_MS);
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${day}.${month}.${date.getFullYear()}`;
}

async function seedLoan(request: APIRequestContext) {
  const tag = randomUUID().slice(0, 8);
  const title = `Мастер и Маргарита ${tag}`;
  const name = `Анна ${tag}`;
  const book = await createBook(request, title);
  const reader = await createReader(request, name);
  const loan = await createLoan(request, book.id, reader.id);
  return { title, name, loan };
}

test('renews a loan and shows the new due date in the status and the row', async ({
  page,
  request,
}) => {
  const { title, name, loan } = await seedLoan(request);
  await page.goto('/v2/');

  const loans = page.getByRole('region', { name: 'Выдачи', exact: true });
  const row = loans.getByRole('table', { name: 'Выдачи' }).getByRole('row', { name: title });
  await row.getByRole('button', { name: 'Продлить' }).click();

  const newDue = formatDue(loan.dueAt, RENEW_DAYS);
  await expect(loans.getByRole('status')).toHaveText(
    `Продлено: «${title}», ${name}. Новый срок: ${newDue}`,
  );
  await expect(row).toContainText(newDue);
  await expect(row.getByText('продлена 1 из 2')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('shows renewed 2 of 2 after the second renewal', async ({ page, request }) => {
  const { title, loan } = await seedLoan(request);
  await page.goto('/v2/');

  const loans = page.getByRole('region', { name: 'Выдачи', exact: true });
  const row = loans.getByRole('table', { name: 'Выдачи' }).getByRole('row', { name: title });
  await row.getByRole('button', { name: 'Продлить' }).click();
  await expect(row.getByText('продлена 1 из 2')).toBeVisible();

  await row.getByRole('button', { name: 'Продлить' }).click();
  await expect(row.getByText('продлена 2 из 2')).toBeVisible();
  await expect(row).toContainText(formatDue(loan.dueAt, 2 * RENEW_DAYS));
});

test('refuses the third renewal with the limit text and keeps the row', async ({
  page,
  request,
}) => {
  const { title, loan } = await seedLoan(request);
  await page.goto('/v2/');

  const loans = page.getByRole('region', { name: 'Выдачи', exact: true });
  const row = loans.getByRole('table', { name: 'Выдачи' }).getByRole('row', { name: title });
  await row.getByRole('button', { name: 'Продлить' }).click();
  await expect(row.getByText('продлена 1 из 2')).toBeVisible();
  await row.getByRole('button', { name: 'Продлить' }).click();
  await expect(row.getByText('продлена 2 из 2')).toBeVisible();

  // Кнопка данными клиента не блокируется: отказ приходит от сервера
  await row.getByRole('button', { name: 'Продлить' }).click();

  await expect(loans.getByRole('alert')).toHaveText(
    'Лимит продлений исчерпан: выдачу можно продлить не больше 2 раз',
  );
  await expect(page.getByRole('alert')).toHaveCount(1);
  await expect(row.getByText('продлена 2 из 2')).toBeVisible();
  await expect(row).toContainText(formatDue(loan.dueAt, 2 * RENEW_DAYS));
});

test('shows the overdue refusal above the table for an overdue loan', async ({ page }) => {
  const books: BookView[] = [
    {
      id: 'b-overdue',
      title: 'Бесы',
      author: 'Ф. Достоевский',
      isbn: '978-5-17-000000-4',
      copies: 1,
      available: 0,
    },
  ];
  const readers: ReaderView[] = [
    { id: 'r-overdue', name: 'Борис Иванов', contact: 'boris@example.com' },
  ];
  const overdueLoan = {
    id: 'l-overdue',
    bookId: 'b-overdue',
    readerId: 'r-overdue',
    issuedAt: '2026-01-01T10:00:00.000Z',
    dueAt: '2026-01-15T10:00:00.000Z',
    returnedAt: null,
    overdue: true,
    renewalCount: 0,
  };
  const loans: LoanView[] = [overdueLoan];
  await stubLists(page, { books, readers, loans });
  await page.route('**/api/loans/*/renew', async (route) => {
    await route.fulfill({ status: 409, json: { code: 'LOAN_OVERDUE' } });
  });
  await page.goto('/v2/');

  const section = page.getByRole('region', { name: 'Выдачи', exact: true });
  const table = section.getByRole('table', { name: 'Выдачи' });
  const row = table.getByRole('row', { name: 'Бесы' });
  await row.getByRole('button', { name: 'Продлить' }).click();

  const alert = section.getByRole('alert');
  await expect(alert).toHaveText('Просроченную выдачу продлить нельзя. Сначала примите возврат');
  await expect(alert).toBeFocused();
  await expect(page.getByRole('alert')).toHaveCount(1);
  const alertBox = await alert.boundingBox();
  const tableBox = await table.boundingBox();
  expect(alertBox && tableBox && alertBox.y < tableBox.y).toBe(true);
  await expect(row.getByText(/продлена/)).toHaveCount(0);
});
