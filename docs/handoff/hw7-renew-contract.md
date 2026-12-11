# Контракт ДЗ-7: продление выдачи

Контракт команды агентов фазы 10: оркестратор (основная сессия), `backend`, `frontend`, `reviewer`.
Оркестратор коммитит его до запуска агентов (D-07). Агенты стартуют от этого коммита, `START_SHA`
записан в `docs/handoff/hw7-run-log.md`. Код или тест требует отступить от контракта — это вопрос HITL
(раздел «HITL»), а не молчаливый выбор.

## Источник и объём

- Источник: `.planning/phases/04-discovery-prodlenie-i-peni/04-SPEC.md`, требования R1, R2, R7, R8 в объёме D-01
  (`10-CONTEXT.md`). UI — `10-UI-SPEC.md` фазы 10.
- В объёме: продление выдачи на 14 дней от текущего срока, не больше 2 раз (R1); порядок отказов (R2); маршрут
  `POST /api/loans/:id/renew` (R7); кнопка «Продлить» в `/v2/` (R8).
- Вне объёма: R3–R6 (пени, долг, блокировка выдачи должнику), код `READER_HAS_DEBT`, продление читателем (продлевает
  только библиотекарь, D-02), старый клиент `src/client/` и страница `/`.
- Новых npm-пакетов нет. Понадобился пакет — HITL.

## Домен (`src/domain/`)

Типы в `src/domain/types.ts`:

- `Loan.renewalCount: number` — сколько раз выдачу продлили; у новой выдачи 0.
- `LoanPolicy.maxRenewals: number` — сколько продлений разрешено.
- `LoanErrorCode` дополняется кодами `'LOAN_OVERDUE'` и `'RENEWAL_LIMIT_REACHED'`.

В `src/domain/loans.ts`:

- `DEFAULT_LOAN_POLICY = { loanLimit: 3, loanDays: 14, maxRenewals: 2 }`.
- `checkoutBook` создаёт выдачу с `renewalCount: 0`.
- Новая функция рядом с `returnBook`, результат `{ ok: true, loan }` или `{ ok: false, code }`, аргумент не мутируется:

  ```ts
  export function renewLoan({
    loan,
    now,
    policy = DEFAULT_LOAN_POLICY,
  }: {
    loan: Loan;
    now: Date;
    policy?: LoanPolicy;
  }): LoanResult;
  ```

Порядок проверок (R2): первая сработавшая проверка даёт отказ.

| Порядок | Условие                                       | Код                     |
| ------- | --------------------------------------------- | ----------------------- |
| 1       | `loan.returnedAt !== null` — выдача закрыта   | `LOAN_ALREADY_RETURNED` |
| 2       | `isOverdue(loan, now)` — строго `now > dueAt` | `LOAN_OVERDUE`          |
| 3       | `loan.renewalCount >= policy.maxRenewals`     | `RENEWAL_LIMIT_REACHED` |

Успех:

- новый `dueAt` = текущий `dueAt` + `policy.loanDays` дней, от текущего срока, не от `now`;
- `renewalCount + 1`;
- `id`, `bookId`, `readerId`, `issuedAt`, `returnedAt` не меняются.

В момент `now == dueAt` продление разрешено: просрочки ещё нет (R1, как у `isOverdue`).

Тесты в `tests/unit/loans.test.ts`, по TDD (сначала красный тест):

- первое продление при `now = D` даёт срок `D + 14 дней` и `renewalCount` 1; второе — `D + 28 дней` и 2;
- третье продление — `RENEWAL_LIMIT_REACHED`, выдача не меняется;
- продление в момент `now == dueAt` разрешено, на миллисекунду позже — `LOAN_OVERDUE`;
- на каждую соседнюю пару кодов свой тест (R2): закрытая и просроченная выдача — `LOAN_ALREADY_RETURNED`;
  просроченная с исчерпанным лимитом — `LOAN_OVERDUE`;
- `checkoutBook` даёт `renewalCount: 0`;
- `policy` с другими `maxRenewals` и `loanDays` учитывается.

## API (`src/server/`)

`POST /api/loans/:id/renew`. Тела нет. Роль `librarian`: `...access('librarian')`, как у `/return` (D-02).

Реализация — копия маршрута `/return` в `src/server/app.ts`:

1. `parse(idParams, req.params)`.
2. `storage.run(contextOf(res), async (repo) => { … })`. В режиме JSON это `serial()`, в Postgres — одна транзакция.
3. Внутри той же транзакции `repo.getLoan(id, { forUpdate: true })`: блокировка строки выдачи против гонки двух
   продлений.
4. Выдачи нет — `throw new ApiError(404, 'LOAN_NOT_FOUND')`.
5. `renewLoan({ loan: existing, now: now() })`; отказ — `throw new ApiError(409, result.code)`.
6. `repo.saveLoan(result.loan)`, ответ — сохранённая выдача.

| Статус    | Когда                      | Тело                                                                                                    |
| --------- | -------------------------- | ------------------------------------------------------------------------------------------------------- |
| 200       | Продлено                   | Выдача `{ id, bookId, readerId, issuedAt, dueAt, returnedAt, renewalCount }`, `dueAt` — новый срок, ISO |
| 404       | Выдачи с таким id нет      | `{ code: 'LOAN_NOT_FOUND' }`                                                                            |
| 409       | Отказ домена               | `{ code }`: `LOAN_ALREADY_RETURNED`, `LOAN_OVERDUE` или `RENEWAL_LIMIT_REACHED`                         |
| 401 / 403 | Нет входа / вошёл читатель | `UNAUTHENTICATED` / `FORBIDDEN` по общей схеме ролей                                                    |
| 400       | id не прошёл разбор        | Как у `/return`                                                                                         |

- `GET /api/loans` отдаёт `renewalCount` у каждой выдачи: поле `Loan` попадает в `{ ...loan, overdue }` само.
- Ответы `POST /api/loans` и `/return` тоже содержат `renewalCount`.
- Тесты API — в новом файле `tests/unit/api-renew.test.ts` на JSON-хранилище (supertest, по образцу
  `tests/unit/api-crud.test.ts`): 200 с новым сроком и счётчиком, 404, каждый 409, `renewalCount` в `GET /api/loans`.
- 403 читателю проверит матрица доступа `tests/db/access-matrix.test.ts`, когда оркестратор добавит строку маршрута в
  `docs/api-spec.md` (10-04).

## Хранилища

Postgres:

- `db/migrations/005-renewals.sql`: `alter table loans add column renewal_count integer not null default 0 check
(renewal_count >= 0);`. В начале файла русский комментарий по образцу `004-ai-usage.sql`, включая «Применённый файл
  менять нельзя…». Существующие выдачи получают 0. Права `library_api` на `loans` выданы на всю таблицу
  (`001-schema.sql`), отдельный `grant` не нужен. Файлы 001–004 не меняются.
- `src/server/postgres/postgres-repository.ts`: колонка в `LOAN_COLUMNS`, в разборе строки
  (`renewalCount: row.renewal_count`) и в upsert `saveLoan` (`renewal_count = excluded.renewal_count`).
- `src/server/postgres/import-json.ts`: импорт переносит `renewalCount` в `renewal_count`.

JSON (`src/server/json-file-repository.ts`):

- в `storeSchema` у выдачи `renewalCount: z.number().int().min(0).default(0)`. Старый файл без поля читается как 0,
  следующая запись сохраняет поле;
- `STORAGE_VERSION` остаётся 1: D-03 разрешает нормализацию при чтении, а повышение версии сломало бы откат кода;
- без поля в схеме zod отбросит `renewalCount` при чтении, и счётчик потеряется. Нужен тест в
  `tests/unit/json-file-repository.test.ts`: «старый файл без поля читается как 0 и после продления сохраняется с полем».

## UI `/v2/` (`src/client-v2/`)

Следует `10-UI-SPEC.md`: Component Inventory, Layout, Interaction, Copywriting Contract, e2e-ориентиры.
Файл `src/client/api.ts` заморожен и не меняется (решение автора «A+settings.json» в 10-01), поэтому всё новое
делается в `src/client-v2/`.

- `src/client-v2/api/live-client.ts`:
  - `renewLoan(loanId: string): Promise<unknown>` — `POST /api/loans/${encodeURIComponent(loanId)}/renew` через
    локальный `call`; ответ — JSON как есть (`unknown`, как у `returnLoan`);
  - тип `V2Api = typeof api & { renewLoan: (loanId: string) => Promise<unknown> }`, где `api` взят из
    `src/client/api.ts`;
  - в `LIVE_MESSAGES` добавляются `LOAN_OVERDUE` и `RENEWAL_LIMIT_REACHED` с текстами из таблицы ниже.
- `src/client-v2/loan-view.ts`: `readRenewalCount(loan: unknown): number` возвращает целое ≥ 0 из поля
  `renewalCount`. Если поля нет (старый сервер, демо без поля), возвращает 0. `LoanView` не меняется.
- `App.tsx`:
  - принимает `api: V2Api`;
  - `renewLoan(loanId)` идёт через `run('renew', …)` по образцу `returnLoan`;
  - `OutcomePlace` дополняется `'renew'`: итог над таблицей выдач, фокус на итог (`tabindex="-1"`).
- `features/LoansSection.tsx`:
  - проп `onRenew: (loanId: string) => Promise<boolean>` по образцу `onReturn`;
  - кнопка «Продлить» (`variant="outline"`, `size="sm"`) стоит после «Вернуть» в той же ячейке, контейнер
    `flex flex-wrap gap-2`;
  - кнопка есть у каждой невозвращённой выдачи; у возвращённой нет обеих кнопок;
  - общий `useBusy` строки блокирует обе кнопки на время запроса и перечитывания списка;
  - данными клиента кнопка не блокируется: правило продления считает сервер.
- Под сроком «Вернуть до» выводится строка «продлена N из 2»: `<span class="block">`, `text-sm tabular-nums`, только
  при N ≥ 1. `MAX_RENEWALS = 2` — константа показа в клиенте, не правило.
- `src/client-v2/v2/main.tsx` собирает `V2Api` из `api` и `renewLoan` и оборачивает `guardSession`, как остальные
  вызовы.
- `src/client-v2/demo/demo-api.ts`:
  - возвращает `V2Api`;
  - `renewLoan` — заглушка с отказом `ApiError('INTERNAL_ERROR')` (D-08);
  - доменную `renewLoan` к демо подключает оркестратор после слияния (10-04);
  - поле `renewalCount: 0` в семени демо уже добавлено коммитом контракта.
- Слои: домен импортируется только в `src/client-v2/demo/` (тест `tests/unit/client-v2-layers.test.ts`).

Тексты дословно по Copywriting Contract. Клиент, `docs/api-spec.md` и e2e берут одни и те же тексты.

| Ситуация                             | Текст                                                                                                                                                                         | Где                                 |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| Успех                                | «Продлено: «Мастер и Маргарита», Анна Петрова. Новый срок: 28.11.2026». Срок берётся из ответа через `readDueAt`. Если срока в ответе нет, часть «. Новый срок: …» опускается | Над таблицей выдач, `role="status"` |
| `LOAN_ALREADY_RETURNED`              | Книга уже возвращена                                                                                                                                                          | Над таблицей выдач, `role="alert"`  |
| `LOAN_OVERDUE`                       | Просроченную выдачу продлить нельзя. Сначала примите возврат                                                                                                                  | Над таблицей выдач, `role="alert"`  |
| `RENEWAL_LIMIT_REACHED`              | Лимит продлений исчерпан: выдачу можно продлить не больше 2 раз                                                                                                               | Над таблицей выдач, `role="alert"`  |
| `LOAN_NOT_FOUND`                     | Выдача не найдена                                                                                                                                                             | Над таблицей выдач, `role="alert"`  |
| Запись прошла, список не перечитался | Сохранено, но список не обновился. Обновите страницу                                                                                                                          | Над таблицей выдач                  |
| Сеть / неизвестный код               | Сервер недоступен / Ошибка сервера: унаследованные тексты, не меняются                                                                                                        | Над таблицей выдач, `role="alert"`  |

E2E — файл `tests/e2e/v2-renew.spec.ts`. Frontend его пишет, но не запускает; запускает оркестратор на слитой ветке.

- Строка ищется по названию книги, как у «Вернуть». Кнопка — `row.getByRole('button', { name: 'Продлить' })`, без
  отдельного `aria-label`.
- Сценарии:
  - продление: новый срок в строке и в итоге `getByRole('status')`, затем `row.getByText('продлена 1 из 2')`;
  - второе продление: «продлена 2 из 2»;
  - третье продление: текст лимита в `getByRole('alert')`, строка не меняется;
  - просроченная выдача: текст `LOAN_OVERDUE`.
- Данные первых трёх сценариев тест создаёт сам через настоящий API, seed не трогает.
- Сервер считает срок от текущего времени, поэтому просрочку на настоящем API за время теста не получить. Просроченную
  выдачу и её отказ тест подменяет через `page.route`, как `stubLists` в `tests/e2e/fake-api.ts`.
- `v2-layout`, `v2-lock`, `v2-lists` и остальные e2e должны остаться зелёными: две кнопки в ячейке, порядок Tab,
  ширина 390 px.

## Роли и зоны

Зону записи держит hook `.claude/hooks/write-scope.ts` (10-01).

| Роль                          | Пишет                                                                                               | Делает                                                                                                                                                                                                                                                                            |
| ----------------------------- | --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `backend`                     | `src/domain/`, `src/server/`, `db/migrations/`, `tests/unit/`, `docs/handoff/hw7-backend-report.md` | Домен по TDD, JSON-хранилище, маршрут, миграция 005, `PostgresRepository`, импорт; unit-тесты                                                                                                                                                                                     |
| `frontend`                    | `src/client-v2/`, `tests/e2e/`, `tests/unit/`, `docs/handoff/hw7-frontend-report.md`                | Кнопка и итог в `/v2/`, `live-client`, `loan-view`, демо-заглушка; unit-тесты; e2e-сценарий без запуска                                                                                                                                                                           |
| `reviewer`                    | Ничего, только чтение                                                                               | Ревью diff ветки против контракта, `AGENTS.md` и `.claude/rules/`                                                                                                                                                                                                                 |
| Оркестратор (основная сессия) | Всё остальное                                                                                       | Контракт и журнал; ревью и слияние веток; `tests/db/renew.test.ts`; строки `docs/api-spec.md` (маршрут, коды, поле `renewalCount`); раздел «Схема данных» в `docs/architecture.md`; подключение доменной `renewLoan` к демо; `npm run check` и `npm run test:e2e` на слитой ветке |

- В `tests/unit/` пишут обе роли, поэтому файлы делятся так, чтобы при слиянии не было конфликтов:
  - backend: `loans.test.ts`, `json-file-repository.test.ts`, новый `api-renew.test.ts`;
  - frontend: `live-client.test.ts`, `loan-view.test.ts`, `demo-api.test.ts`, `prototype-scenarios.test.ts` и новые
    файлы по имени своих модулей.
- Файл, который правит другая роль, не трогать. Нужен общий файл — HITL.

## Готовность

Агент считает работу готовой, когда в его worktree выполнены все условия:

- зелёные `npm run typecheck`, `npm run lint`, `npm run format:check`;
- в `npm test` красные только известные тесты этой Windows-копии из списка ниже. Любой другой красный тест надо
  исправить. Не получается — HITL;
- изменения закоммичены в ветку worktree, отчёт написан.

Известные красные тесты. Прогон `npm test` на `82b88da` до контракта: `19 failed | 997 passed (1016)`. Все 19 — тесты,
которые запускают скрипт hook отдельным процессом. На Windows такой запуск через `node_modules/.bin/tsx` возвращает
статус `null` (`expected null to be 0` или `2`), а `format-and-lint` ещё и не может создать symlink (`EPERM`). Логику
hook проверяют соседние тесты тех же файлов, они зелёные. Эти файлы фаза не трогает:

| Файл                                   | Группа                          | Красных               |
| -------------------------------------- | ------------------------------- | --------------------- |
| `tests/unit/format-and-lint.test.ts`   | `format-and-lint hook script`   | 2                     |
| `tests/unit/pre-compact.test.ts`       | `pre-compact hook script`       | 3                     |
| `tests/unit/protect-files.test.ts`     | `protect-files hook process`    | 8                     |
| `tests/unit/reviewer-readonly.test.ts` | `reviewer-readonly hook script` | 3                     |
| `tests/unit/session-start.test.ts`     | `session-start hook script`     | 3                     |
| `tests/unit/write-scope.test.ts`       | `write-scope hook script`       | 4 (только в worktree) |

В worktree агента к ним добавляются 4 теста `write-scope hook script` (статус `1`): на Windows Claude Code не создаёт ссылку `node_modules` в worktree, зависимости находятся в каталоге основной копии выше, а тест ищет `tsx` в `<worktree>/node_modules`. Проба 2026-12-11 это показала, автор принял отклонение (вариант A). Итого в worktree ожидается `23 failed`.

В отчёте агент пишет итоговую строку `npm test` и подтверждает, что красные тесты — ровно эти 23: 19 из первых пяти строк таблицы и 4 `write-scope hook script`.

Агенты не запускают `npm run test:db`, `npm run test:e2e`, `npm run check`, `npm run dev`: им нужны Docker и общая
база `library_test`. Их запускает оркестратор на слитой ветке (D-08).

Правила коммитов:

- Conventional Commits: тип на английском, описание на русском;
- без атрибуции агента;
- `git add` только явными путями своей зоны;
- без push, слияния и Pull Request.

PostToolUse `format-and-lint` на Windows падает с ENOENT. Тогда файл форматируется вручную:
`npx prettier --write <файл зоны>`.

## HITL

По D-10 агент останавливается и пишет вопрос в раздел «Вопросы HITL» своего отчёта, а не обходит проблему, если:

- нужен новый npm-пакет;
- код или тест расходится с контрактом;
- тест не удаётся сделать зелёным;
- нужен файл вне своей зоны.

Оркестратор показывает вопрос автору дословно, ждёт ответа и продолжает агента через SendMessage с ответом автора.

## Отчёт

Файл `docs/handoff/hw7-<роль>-report.md` в ветке агента, закоммичен последним коммитом. Разделы:

- **Сделано** — что реализовано по разделам контракта.
- **Коммиты** — SHA и заголовок каждого коммита; время — по меткам `git log --format='%h %cI %s'`.
- **Проверки** — команды из «Готовности» и их итог: число passed и failed, имена красных тестов.
- **Вопросы HITL** — вопросы или «нет».
- **Расхождения с контрактом** — что сделано иначе и почему, или «нет».

Токены агент не считает: оркестратор берёт их из уведомления о завершении и разбора JSONL (D-13).
