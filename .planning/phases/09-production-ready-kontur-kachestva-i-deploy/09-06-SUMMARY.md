---
phase: 09-production-ready-kontur-kachestva-i-deploy
plan: 6
subsystem: testing
tags: [vitest, supertest, boundaries, error-paths, concurrency, coverage, tdd]

requires:
  - phase: 09-05
    provides: "Отчёт покрытия unit и db, цифры «до»"
provides:
  - "docs/test-matrix.md: категории D-15 → существующие и новые тесты, красные прогоны, непокрытые ветки, покрытие до и после"
  - "tests/unit/api-boundaries.test.ts: 12 тестов границ ввода и error paths через HTTP"
  - "Граница срока через API и гонка на пороге лимита читателя на Postgres"
affects: [09-08, 09-09]

requirements-completed: [HW6-3]

plan_head_before: dfdc6a6
plan_head_after: 0547645

actuals:
  tasks: 3
  commits: 4

tech-stack:
  added: []
  patterns:
    - "Тест, прошедший сразу, доказывается временной мутацией src с сохранённым прогоном одного теста и откатом git checkout"

key-files:
  created:
    - tests/unit/api-boundaries.test.ts
    - docs/test-matrix.md
  modified:
    - tests/unit/api.test.ts
    - tests/db/api-loans.test.ts
    - docs/memory.md

key-decisions:
  - "Настоящих багов не найдено: все 15 новых тестов прошли на исходном коде, каждый показан красным мутацией"
  - "Гонка на пороге лимита использует разные книги, чтобы запросы ждали блокировку читателя, а не книги"
  - "Непокрытые ветки вне категорий D-15 записаны в матрицу с причиной, тестами не добирались"

coverage:
  - id: D1
    description: "Граница срока через API"
    requirement: HW6-3
    verification:
      - kind: unit
        ref: "tests/unit/api.test.ts «returns a loan exactly at the due time without marking it overdue», «marks an unreturned loan overdue one millisecond after the due time» (красные: .local/red-09-06-due-return.txt, .local/red-09-06-due-overdue.txt)"
        status: pass
  - id: D2
    description: "Границы ввода и error paths через HTTP"
    requirement: HW6-3
    verification:
      - kind: unit
        ref: "tests/unit/api-boundaries.test.ts, 12 passed; 12 красных файлов .local/red-09-06-*.txt"
        status: pass
  - id: D3
    description: "Гонка на пороге лимита читателя"
    requirement: HW6-3
    verification:
      - kind: integration
        ref: "tests/db/api-loans.test.ts «issues one loan when two checkouts race at the reader limit» (красный: .local/red-09-06-race.txt, [201, 201])"
        status: pass
  - id: D4
    description: "Матрица тестов и покрытие до и после"
    requirement: HW6-3
    verification:
      - kind: other
        ref: "docs/test-matrix.md"
        status: pass
---

# Phase 09 Plan 06: граничные случаи, error paths и матрица тестов Summary

**15 новых тестов по категориям D-15 (срок, длины, экземпляры, cookie, 5xx, гонка на пороге лимита), каждый с красным прогоном; матрица «категория → тесты» в `docs/test-matrix.md`.**

## Performance

- Duration: ~60 min
- Tasks: 3
- Files: 5

## Accomplishments

- База Task 1: `grep -c "it(" tests/unit/api.test.ts` = 20 до, 22 после.
- `api.test.ts`: возврат ровно в `dueAt` без просрочки и просрочка через 1 мс после срока.
- `api-boundaries.test.ts`: 501 символ, обрезка пробелов, поля из пробелов, 0 экземпляров на создании и правке, максимум + 1, пустые фильтры выдач, 500 `INTERNAL_ERROR` без текста ошибки, 500 без пути файла, cookie без `=` и пустая cookie сессии, 502 при отказе модели не-Error и при теле ответа неверной формы.
- `tests/db/api-loans.test.ts`: две выдачи разных книг читателю с 2 из 3 активных выдач — ровно 201 и 409 `LOAN_LIMIT_REACHED`, в БД 3 активные выдачи.
- `docs/test-matrix.md`: восемь категорий D-15, непокрытые ветки с причинами, покрытие до и после.

### Красные прогоны (`.local/`, не в git)

| Файл | Мутация |
| --- | --- |
| `red-09-06-due-return.txt` | `isOverdue` без `loan.returnedAt === null &&` |
| `red-09-06-due-overdue.txt` | `isOverdue`: `> dueAt + 1` |
| `red-09-06-title-501.txt` | `fieldText` `.max(MAX_TEXT_LENGTH + 1)` |
| `red-09-06-trim.txt` | `fieldText` без `.trim()` |
| `red-09-06-blank-fields.txt` | `fieldText` `.min(0)` |
| `red-09-06-empty-filters.txt` | `fieldText` `.min(0)` |
| `red-09-06-copies-zero.txt` | `copiesField` `.min(0)` |
| `red-09-06-copies-max.txt` | `.max(MAX_COPIES + 1)` |
| `red-09-06-internal-error.txt` | 500 с `message: String(error)` |
| `red-09-06-unreadable-file.txt` | `load()` отдаёт пустые списки на любую ошибку |
| `red-09-06-cookie-no-equals.txt` | `readCookie` без `if (index === -1) continue;` |
| `red-09-06-cookie-empty.txt` | `readCookie` возвращает пустую строку |
| `red-09-06-ai-non-error.txt` | лог с `String(error)` |
| `red-09-06-ai-bad-shape.txt` | тело модели без проверки схемы |
| `red-09-06-race.txt` | `getReader(readerId)` без `forUpdate` — `[201, 201]` |

В каждом прогоне `1 failed`. После каждой мутации — `git checkout -- <файл>` и проверка `git diff --quiet -- src/domain src/server`; в коммитах `src/` не менялся.

### Покрытие (строки / ветки / функции)

| Прогон | До (09-05) | После (09-06) |
| --- | --- | --- |
| unit | 68.06% / 68.2% / 71.25% | 69.25% / 70.38% / 71.66% |
| db | 72.4% / 59.22% / 70% | 72.4% / 59.22% / 70% |

## Task Commits

1. `e58ad41` test: срок выдачи ровно в dueAt через API
2. `4f2a5ee` test: границы ввода и error paths через API
3. `103474e` test: гонка выдач на пороге лимита читателя
4. `0547645` docs: матрица тестов и покрытие

## Verification

- `npm run check`: typecheck, lint, format:check зелёные; `npm test` 793/794 — красный только известный тест hook `format-and-lint` (принятое отклонение).
- `npm run test:db`: 12 файлов, 113 passed.
- `npm run coverage`, `npm run coverage:db` — числа «после» в матрице.

## Deviations from Plan

- Матрица создана в коммите Task 1 сразу со строками Task 2 (тесты Task 2 уже были написаны). Поэтому коммит Task 2 содержит только `api-boundaries.test.ts`.
- Тесты на непокрытые ветки сверх behavior не добавлялись: все ветки из отчёта, непокрытые в обоих прогонах, вне категорий D-15 или недостижимы через HTTP. Они записаны в матрицу с причиной.

## Issues Encountered

- Hook format-and-lint падает с ENOENT на каждой правке; Prettier и ESLint запускались вручную.
- Многострочные мутации через python-скрипт не совпали с текстом (экранирование `\n` в аргументах); переделаны на построчный `sed`.

## Known Stubs

Нет.

## Threat Flags

Нет.
