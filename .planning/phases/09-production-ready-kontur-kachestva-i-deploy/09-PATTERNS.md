# Phase 9: Production Ready - Pattern Map

**Mapped:** 2026-12-07
**Files analyzed:** 17 новых или изменяемых
**Analogs found:** 11 / 17 (6 без аналога в репозитории: workflow-файлы и отчёты, брать из RESEARCH.md)

Все пути аналогов проверены как tracked (`git ls-files`). Каталога `.github/` в репозитории нет.

## File Classification

| Новый/изменяемый файл | Role | Data Flow | Closest Analog | Match |
|---|---|---|---|---|
| `src/server/request-log.ts` | middleware | event-driven (`res.on('finish')`) | `src/server/origin-check.ts` | role-match |
| `src/server/app.ts` (изменение: requestLog, `/api/health/ready`, `res.locals.errorCode` в `handleError`) | route/config | request-response | сам `src/server/app.ts` строки 102-119, 303-326 | exact |
| `src/server/postgres/postgres-storage.ts` (`ping()`) | service | request-response | сам файл, `withRequestContext` строки 9-31 | exact |
| `src/server/index.ts` (передать `readiness`) | config | request-response | сам файл | exact |
| `tests/unit/request-log.test.ts` | test | request-response | `tests/unit/cors.test.ts` | role-match |
| `tests/unit/health-ready.test.ts` | test | request-response | `tests/unit/health.test.ts`, `tests/unit/body-parser-errors.test.ts` | exact |
| `tests/db/health-ready.test.ts` (или кейс в `postgres-storage.test.ts`) | test | CRUD (реальный пул) | `tests/db/postgres-storage.test.ts` | exact |
| `tests/unit/api-spec.test.ts` (исключение `/api/health/ready`) | test | transform | сам файл, строки 51-57 | exact |
| `docs/api-spec.md` (строка ready, счётчик маршрутов) | docs | - | сам файл (таблица, строка 72, 165) | exact |
| `tests/unit/workflows.test.ts` | test | file-I/O | `tests/unit/nginx-config.test.ts` | exact |
| `.github/workflows/ci.yml`, `deploy.yml` | config | batch | нет | none |
| `vite.config.ts` (`test.coverage`), `package.json` (`coverage`, `coverage:db`) | config | - | `vite.config.ts` строки 36-38, `package.json` скрипты | role-match |
| `docker-compose.yml` | config | - | сам файл, healthcheck строки 26-29 | exact (изменений может не быть) |
| `docs/security-audit.md`, `test-matrix.md`, `agent-e2e-protocol.md`, `branch-protection.md` + `.json` | docs | - | `docs/security-checklist.md` (по форме) | partial |
| Тесты error paths и границ в `tests/unit/*`, `tests/db/*` | test | request-response | `tests/unit/body-parser-errors.test.ts`, `tests/db/postgres-storage.test.ts` | exact |
| `README.md` («Модуль 6») | docs | - | раздел «Выкладка», строки около 320-345 | role-match |

## Pattern Assignments

### `src/server/request-log.ts` (middleware, event-driven)

**Analog:** `src/server/origin-check.ts` (своя middleware без пакета, фабрика, комментарии на русском).

**Imports и форма фабрики** (origin-check.ts:1-2, 18-27):
```typescript
import type { RequestHandler } from 'express';
import { ApiError } from './api-error.js';
// ...
export function originCheck(allowed: ReadonlySet<string>): RequestHandler {
  return (req, _res, next) => {
    // ...
    next();
  };
}
```
Применить: `export function requestLog(write = ..., now = () => new Date()): RequestHandler`, зависимости (`write`, `now`) параметрами фабрики ради тестов (AGENTS.md: даты параметром). Расширение `.js` в импортах, без `any`. Эскиз тела: RESEARCH.md Pattern 6 (`res.on('finish')`, путь из `req.originalUrl.split('?')[0]`, `process.stdout.write(JSON.stringify(...))`, поле `errorCode` из `res.locals['errorCode']`; 2xx health-запросы не писать).

**Подключение** (app.ts:102-106): сейчас первым стоит `app.use(corsMiddleware(allowedOrigins))`. `app.use(requestLog(...))` поставить перед ним, чтобы логировались preflight и 403 от `originCheck`.

### `src/server/app.ts` (route + error handler)

**Health** (app.ts:117-119), `/api/health` стоит до `createAuthRouter` и без доступа к хранилищу, оставить как есть:
```typescript
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});
```
Рядом добавить `/api/health/ready` (эскиз в RESEARCH.md Pattern 5; ответ 503 `{ code: 'DB_UNAVAILABLE' }`, код уже есть в api-spec.md:165). В `AppDeps` (app.ts:24-36) добавить необязательное поле в стиле соседей: комментарий над полем, `readiness?: () => Promise<void>`; в деструктуризацию `createApp` (app.ts:92-100) добавить параметр.

**Код ошибки для лога** (app.ts:303-326): в каждой из четырёх веток `handleError` перед `res.status(...)` выставить `res.locals['errorCode']`. Сигнатура уже даёт `res`: `const handleError: ErrorRequestHandler = (error, _req, res, _next) => {`. Существующий `console.error(error)` строка 322 не трогать.

### `src/server/postgres/postgres-storage.ts` (`ping()`)

**Analog:** `PostgresStorage` (строки 34-40), пул хранится как `private readonly pool: pg.Pool`. Добавить метод класса `ping(): Promise<void>` с `await this.pool.query('select 1')` и коротким таймаутом через `Promise.race`. Рядом с `withRequestContext` не лезть: ping не требует контекста пользователя и RLS.
```typescript
export class PostgresStorage implements Storage {
  constructor(private readonly pool: pg.Pool) {}
  run<T>(ctx: RequestContext, fn: ...) { ... }
}
```
Интерфейс `Storage` (src/server/storage.ts) не расширять, `readiness` передаётся в `createApp` отдельной зависимостью из `src/server/index.ts` (`() => storage.ping()`).

### `tests/unit/health-ready.test.ts` (test, request-response)

**Analog:** `tests/unit/health.test.ts` (JSON-репозиторий, supertest) и `tests/unit/body-parser-errors.test.ts` (заглушка репозитория, `vi.spyOn(console, 'error')`).

**Форма** (health.test.ts:1-17):
```typescript
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/server/app.js';
import { JsonFileRepository } from '../../src/server/json-file-repository.js';

describe('GET /api/health', () => {
  it('returns status ok', async () => {
    const repo = new JsonFileRepository(join(tmpdir(), 'library-health-unused.json'));
    const res = await request(createApp({ repo })).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });
});
```
Для ready: `createApp({ repo: {} as LibraryRepository, readiness: async () => { throw new Error('secret-conn-string') } })`, ожидать 503, `{ code: 'DB_UNAVAILABLE' }` и что `JSON.stringify(res.body)` не содержит текст исключения. Имена тестов на английском, описывают поведение. Проверку «без cookie и Origin» делать явно (cors.test.ts:30 показывает `.set('Origin', ...)` для обратного случая).

### `tests/unit/request-log.test.ts` (test)

**Analog:** `tests/unit/cors.test.ts` (сборка `app` в `beforeEach`, `createApp({ repo, cors })`, supertest). Инжектировать `write` не удаётся через `createApp` без нового поля, поэтому либо тестировать фабрику `requestLog` на мини-приложении `express()`, либо добавить `log?: (line: string) => void` в `AppDeps`. Проверки: одна JSON-строка на запрос; в выводе нет `Cookie`, `Authorization`, `?token=secret`; `errorCode` присутствует для 4xx; health 2xx не пишется.

### `tests/db/*` для ready (test, реальный пул)

**Analog:** `tests/db/postgres-storage.test.ts:1-26` (`apiPool()`, `ownerPool()`, `resetData`, `afterAll` закрывает пулы, пул с `max: 1`). Для сбоя БД использовать пул, закрытый или с недоступным URL, и ожидать 503; для успеха, `PostgresStorage(api).ping()` разрешается. Тест-файлы `tests/db` идут по одному (`vitest.db.config.ts:12`).

### `tests/unit/api-spec.test.ts` (изменение)

Строки 51-57, единственное допустимое изменение, не ослабление:
```typescript
if (route.path === '/api/health' || route.path === '/api/auth/login') continue;
```
Добавить `|| route.path === '/api/health/ready'`. Параллельно обновить `docs/api-spec.md` (таблица маршрутов, число «19 маршрутов», код `DB_UNAVAILABLE` уже описан на строках 72 и 165) и проверить порог `>= 19` в этом тесте и обход в `tests/db/access-matrix.test.ts`.

### `tests/unit/workflows.test.ts` (test, file-I/O)

**Analog:** `tests/unit/nginx-config.test.ts:1-35` (читает конфиг как текст, без парсера, regex и `toContain`).
```typescript
const conf = readFileSync('docker/nginx.conf', 'utf8');
it('rate-limits login requests per client address', () => {
  expect(conf).toMatch(/limit_req_zone .../);
```
Применить: `readFileSync('.github/workflows/ci.yml', 'utf8')`; проверять `name: checks|db|e2e`, отсутствие `paths:`, отсутствие `StrictHostKeyChecking=no`, наличие `--ff-only`, `concurrency`. Новых пакетов (YAML-парсер) не добавлять.

### `.github/workflows/ci.yml`, `deploy.yml` (config, batch)

Аналога в репозитории нет. Брать RESEARCH.md: Pattern 1-3 (job `db`/`e2e`: `postgres:17-alpine`, `docker cp` + `docker exec ... init-roles.sh`, `TEST_DATABASE_URL`, `TEST_MIGRATION_DATABASE_URL`, `E2E_BASE_URL` не задавать), Pattern 7 (`deploy.yml`), «Code Examples» (`checks`). Источник ролей: `docker/postgres/init-roles.sh` (tracked). Имена job'ов `checks`, `db`, `e2e` фиксировать, `paths:`-фильтров нет. Шаг `npm audit` добавлять отдельным коммитом после исправления зависимостей (Pitfall 1). Команды для VPS-шагов: источник `README.md` раздел «Выкладка» (compose up --wait, tools migrate.js):
```bash
docker compose up -d --build --wait
docker compose --profile tools run --rm tools dist/api/server/cli/migrate.js
```

### `vite.config.ts`, `package.json` (coverage)

**Analog:** `vite.config.ts:36-38` блок `test: { include: ['tests/unit/**/*.test.ts'] }`; `vitest.db.config.ts:9-17` для db-конфига. Добавить `coverage: { provider: 'v8', include: ['src/domain/**', 'src/server/**'], reporter: [...] }` по RESEARCH.md. Скрипты в `package.json` (строки 10-28) по стилю соседей: `"coverage": "vitest run --coverage"`, `"coverage:db": "vitest run --config vitest.db.config.ts --coverage ..."`. Установка `@vitest/coverage-v8@5.0.5` с `--save-exact` (как `tailwindcss 4.3.5`, `pg 8.23.1`) только после согласия автора.

### Тесты error paths и границ

**Analog 1:** `tests/unit/body-parser-errors.test.ts:6-37` (заглушка `{} as LibraryRepository`, `vi.spyOn(console, 'error')`, проверка точного тела `{ code: ... }`, `afterEach(vi.restoreAllMocks)`). **Analog 2:** `tests/db/postgres-storage.test.ts` для сбоев БД и конкурентности. Бизнес-правила (лимит ровно на пороге и +1, момент `dueAt`, 0 экземпляров) идут через домен, `now: Date` параметром, TDD (скилл `write-tests`). Существующие тесты не менять.

### Документы (`security-audit.md`, `test-matrix.md`, `agent-e2e-protocol.md`, `branch-protection.md`)

**Analog по форме:** `docs/security-checklist.md` (таблица строк «пункт, статус, проверка командой»), не смешивать с аудитом приложения, только ссылаться. Полезные ссылки для OWASP-прохода: `src/server/origin-check.ts`, `src/server/cors.ts`, `src/server/auth/*`, `docker/nginx.conf`, `Dockerfile`, `docker-compose.yml`. `branch-protection.json` и команда `gh api -X PUT ... --input` готовы в RESEARCH.md Pattern 4.

## Shared Patterns

### Собственная middleware вместо пакета
**Source:** `src/server/origin-check.ts`, `src/server/cors.ts`
**Apply to:** `request-log.ts`. Фабрика возвращает `RequestHandler`, новых зависимостей нет, комментарии на русском.

### Ошибки с кодом, а не строкой
**Source:** `src/server/app.ts:303-326` (`handleError`), `src/server/api-error.ts`
**Apply to:** ready (503 `DB_UNAVAILABLE`), лог (`errorCode` из `res.locals`). Клиенту только код, подробности только в `console.error`.

### Порядок middleware
**Source:** `src/server/app.ts:102-107` (комментарий про «первыми»)
**Apply to:** `requestLog` до `corsMiddleware`; health-маршруты до `createAuthRouter` (без cookie).

### Тесты API через supertest
**Source:** `tests/unit/health.test.ts`, `tests/unit/cors.test.ts`
**Apply to:** все новые unit-тесты маршрутов и middleware. Имена на английском, описывают поведение; хранилище — `JsonFileRepository` во временном каталоге или заглушка `{} as LibraryRepository`.

### Тесты БД
**Source:** `tests/db/postgres-storage.test.ts:1-26`, `tests/db/support/db.ts`
**Apply to:** тесты `ping()` и сбоев БД. Файлы без параллелизма, база `library_test`, не запускать вместе с e2e.

### Синхронность спеки и кода
**Source:** `tests/unit/api-spec.test.ts`, `docs/api-spec.md`
**Apply to:** любой новый маршрут: сначала строка в спеке, затем код.

## No Analog Found

| File | Role | Data Flow | Reason |
|---|---|---|---|
| `.github/workflows/ci.yml` | config | batch | `.github/` отсутствует; использовать RESEARCH.md Patterns 1-4 |
| `.github/workflows/deploy.yml` | config | batch | то же; RESEARCH.md Pattern 7 |
| `docs/branch-protection.json` | config | - | первый payload `gh api`; RESEARCH.md Pattern 4 |
| `docs/agent-e2e-protocol.md` | docs | - | аналогов протоколов нет |
| `docs/test-matrix.md` | docs | - | аналогов нет |
| UptimeRobot-параметры | docs | - | внешний сервис, действия автора |

## Заметки для планировщика

- Ловушки из RESEARCH.md: `npm audit --omit=dev` сейчас завершается кодом 1, шаг в CI только после исправления зависимостей; `reviewer` не может вызывать `gh` (hook), diff через `git diff main...HEAD`; правки тестов hook'ов в рабочем дереве (`M tests/unit/*hook*`) не коммитить.
- Docker healthcheck (`docker-compose.yml:26-29`) остаётся на `/api/health`, не переводить на ready.

## Metadata

**Analog search scope:** `src/server`, `tests/unit`, `tests/db`, `docker-compose.yml`, `docker/`, `vite.config.ts`, `vitest.db.config.ts`, `package.json`, `README.md`, `.claude/agents`
**Files scanned:** около 15 прочитано, около 150 просмотрено в `git ls-files`
**Pattern extraction date:** 2026-12-07
