---
phase: 09-production-ready-kontur-kachestva-i-deploy
plan: 2
subsystem: api
tags: [health-check, readiness, request-log, express, postgres]

requires:
  - phase: 09-01
    provides: "CI на PR #26, согласие на push feat/hw6-production"
provides:
  - "GET /api/health/ready: 200 или 503 DB_UNAVAILABLE без деталей"
  - "PostgresStorage.ping(timeoutMs) и readiness в buildApp (режим Postgres)"
  - "requestLog: одна JSON-строка на запрос в stdout, errorCode из handleError"
affects: [09-03, 09-09, 09-10]

requirements-completed: [HW6-6]

plan_head_before: 4cc95dc6f976a2e41466ae32bc643eed518c5da0
plan_head_after: e758015aa4fd088d719e93e5b548ff2d25beefe2

actuals:
  tokens: 7800
  tasks: 3
  commits: 3

tech-stack:
  added: []
  patterns:
    - "Проба готовности передаётся функцией в AppDeps, интерфейс Storage не расширяется"
    - "Лог запросов: своя middleware с белым списком полей по образцу origin-check.ts"

key-files:
  created:
    - src/server/request-log.ts
    - tests/unit/health-ready.test.ts
    - tests/unit/request-log.test.ts
    - tests/db/health-ready.test.ts
  modified:
    - src/server/app.ts
    - src/server/server.ts
    - src/server/postgres/postgres-storage.ts
    - docs/api-spec.md
    - tests/unit/api-spec.test.ts
    - docs/memory.md

key-decisions:
  - "Docker healthcheck остаётся на /api/health: сбой базы не должен останавливать web через depends_on"
  - "Успешные /api/health и /api/health/ready в лог не пишутся, их отказы 4xx/5xx пишутся"
  - "В ответе ready нет версии и коммита, подробности сбоя только в console.error"
  - "requestLog подключается первой middleware, чтобы 403 ORIGIN_NOT_ALLOWED и preflight попадали в лог"

patterns-established:
  - "errorCode кладётся в res.locals['errorCode'] в каждой ветке handleError"

coverage:
  - id: D1
    description: "GET /api/health/ready отвечает 200 или 503 DB_UNAVAILABLE без текста исключения, без cookie и Origin, с Cache-Control: no-store"
    requirement: HW6-6
    verification:
      - kind: unit
        ref: "tests/unit/health-ready.test.ts"
        status: pass
      - kind: unit
        ref: "tests/unit/api-spec.test.ts"
        status: pass
    human_judgment: false
  - id: D2
    description: "PostgresStorage.ping с таймаутом; buildApp в режиме Postgres подключает readiness, сбой базы даёт 503, liveness остаётся 200"
    requirement: HW6-6
    verification:
      - kind: unit
        ref: "tests/unit/health-ready.test.ts#PostgresStorage.ping"
        status: pass
      - kind: other
        ref: "разовый скрипт: buildApp на 127.0.0.1:1 даёт 503 {code:DB_UNAVAILABLE} за 23 мс, /api/health 200"
        status: pass
      - kind: db
        ref: "tests/db/health-ready.test.ts"
        status: not-run
    human_judgment: false
  - id: D3
    description: "JSON-лог запросов: поля из белого списка, без cookie, Authorization, тел и query; целые строки при параллельных запросах"
    requirement: HW6-6
    verification:
      - kind: unit
        ref: "tests/unit/request-log.test.ts"
        status: pass
    human_judgment: false

duration: 25min
completed: 2026-12-08
status: complete
---

# Phase 09 Plan 02: health/ready и JSON-лог запросов Summary

**Readiness-маршрут `/api/health/ready` с `select 1` и таймаутом 2 с плюс свой JSON-лог запросов API без секретов, с `errorCode` у отказов**

## Performance

- **Duration:** ~25 min
- **Completed:** 2026-12-08
- **Tasks:** 3
- **Files:** 10 (4 созданы, 6 изменены)

## Accomplishments

- `GET /api/health/ready`: 200 `{ status: 'ok' }`; при сбое пробы 503 `{ code: 'DB_UNAVAILABLE' }` через `ApiError`, текст исключения только в `console.error`; `Cache-Control: no-store`; стоит до `createAuthRouter`, cookie и Origin не нужны. В режиме JSON пробы нет, ответ 200. Спека API: 20 маршрутов, строки в таблице маршрутов и ответов.
- `PostgresStorage.ping(timeoutMs = 2000)`: `select 1` в `Promise.race` с таймером, позднее отклонение запроса подавлено. `buildApp` в режиме Postgres передаёт `readiness: () => storage.ping()`.
- `src/server/request-log.ts`: `{ time, method, path, status, durationMs, errorCode? }`, путь без query и не длиннее 512 символов, запись одним `write`. Успешные health-запросы не пишутся. `handleError` ставит `res.locals['errorCode']` во всех четырёх ветках. `buildApp` пишет строки в `process.stdout` в обоих режимах.

## Task Commits

1. **Task 1: readiness-маршрут (tracer)** - `0b9273b` (feat)
2. **Task 2: ping и readiness в buildApp** - `862386f` (feat)
3. **Task 3: JSON-лог запросов** - `e758015` (feat)

RED в каждой задаче показан перед кодом: Task 1 — 6 красных (404 вместо 200, нет заголовка, порог спеки), Task 2 — `ping is not a function`, Task 3 — 8 из 8 красных на утверждениях (лог пуст). Отдельных коммитов `test(...)` нет: план требует один коммит на задачу.

## Verification

- `npx vitest run tests/unit/health-ready.test.ts` — 7 passed; `tests/unit/request-log.test.ts` — 8 passed; `api-spec` и `health` зелёные.
- `npm test`: 765 passed, 1 failed — известный `format-and-lint.test.ts > formats edited file in place with exit code 0` (hook на Windows, вне плана и вне фазы, не трогался).
- `npm run typecheck`, `npm run lint`, `prettier --check` по изменённым файлам — чисто.
- Критерии приёмки: `grep -c '/api/health/ready' docs/api-spec.md` = 2; `toBeGreaterThanOrEqual(20)` найден; маршрут ready (строка 128) раньше `createAuthRouter` (строка 143); `storage.ping()` в `server.ts`; присваиваний `res.locals['errorCode'] =` 4; grep-гейт по `request-log.ts` = 0; `src/server/storage.ts` не менялся.

## Deviations from Plan

### Не выполнено локально

**1. Docker не запущен, `npm run test:db` не прогонялся.** Затронуто: Task 2 (`tests/db/health-ready.test.ts`, критерий «2 passed») и precondition «Docker запущен». Положительный сценарий ready на живой базе проверит CI job `db` на PR #26. Сценарий недоступной базы подтверждён разовым скриптом через `buildApp` на `127.0.0.1:1`: 503 `{"code":"DB_UNAVAILABLE"}`, `no-store`, 23 мс, `/api/health` 200 (скрипт вне репозитория, не закоммичен).

**2. Task 3, шаг push и `gh pr checks --watch` не выполнены.** По указанию оркестратора исполнитель не делает push и не ждёт CI: push `feat/hw6-production` и чтение CI выполняет основная сессия по согласию из 09-01. Критерий «`gh pr checks 26` — checks, db, e2e pass после push» остаётся открытым.

### Auto-fixed Issues

**1. [Rule 1 - Bug] Тип заглушки пула в unit-тесте.** Found during: Task 2. `poolWith(query: () => ...)` не принимал `vi.fn` с аргументом, `tsc` падал. Исправлено сигнатурой `(sql: string) => Promise<unknown>`. Files: `tests/unit/health-ready.test.ts`. Commit: `862386f`.

**2. [Rule 1 - Bug] Тип `Partial<AppDeps>` в тесте лога.** Found during: Task 3. Объединение `repo | storage` не совместимо с Partial. Заменено на `Pick<AppDeps, 'readiness' | 'requestLog'>`. Files: `tests/unit/request-log.test.ts`. Commit: `e758015`.

**Total deviations:** 2 auto-fixed (оба Rule 1, типы тестов), 2 не выполнено локально по окружению и указанию оркестратора. **Impact:** код и unit-тесты готовы, подтверждение db-теста и CI за основной сессией.

## Issues Encountered

- Hook `format-and-lint` на Windows падает с `spawnSync ... ENOENT` (известно, вне фазы): `prettier` и `eslint` запускались вручную через `npx`.
- Первый запуск heredoc для db-теста не создал файл (команды склеились), файл создан через Write.

## Known Stubs

Нет.

## Threat Flags

Нет: новых поверхностей сверх `<threat_model>` не добавлено. T-09-06 (ответ ready без деталей) и T-09-07/T-09-08 (белый список полей лога, экранирование через `JSON.stringify`) закрыты тестами.

## Next Phase Readiness

09-03 (автодеплой и защита `main`) может использовать `/api/health/ready` как цель проверки деплоя. До этого основной сессии нужно: `git push origin feat/hw6-production` (по согласию 09-01, через запрос ask), прочитать `gh pr checks 26` и убедиться, что job `db` зелёный, в частности `tests/db/health-ready.test.ts`. CI на новый push: ожидается, push делает основная сессия.

## Self-Check: PASSED

- Файлы `src/server/request-log.ts`, `tests/unit/health-ready.test.ts`, `tests/unit/request-log.test.ts`, `tests/db/health-ready.test.ts` существуют.
- Коммиты `0b9273b`, `862386f`, `e758015` в ветке `feat/hw6-production` (`rev-list --count` от `4cc95dc` = 3).
