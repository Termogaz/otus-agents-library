# Phase 9: Production Ready: контур качества и деплой - Research

**Researched:** 2026-12-07
**Domain:** GitHub Actions CI/CD, защита ветки, деплой по SSH на VPS (Docker Compose), health check и JSON-лог на Express 5, OWASP-аудит, покрытие Vitest v8, агентный e2e
**Confidence:** MEDIUM-HIGH (код проекта и реестр npm прочитаны и проверены в этой сессии; поведение runner-образа и часть параметров GitHub API взяты из документации или помечены `[ASSUMED]`)

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**AI-ревью PR (HW6-1)**

- **D-01:** Ревьюер — существующий агент `reviewer` из `.claude/agents/reviewer.md`. Он работает только на чтение и запускается в чистом контексте, без истории сессии, которая писала код. На вход он получает diff PR (`gh pr diff <N>`) и правила `AGENTS.md`. Отчёт публикуется в PR через `gh pr review --comment` или `gh pr comment`: находки по уровням Critical, Warning и Info с указанием `файл:строка`.
- **D-02:** Находки Critical и Warning исправляются коммитами в том же PR. Затем в PR публикуется ответ: что исправлено и каким коммитом. Info исправляются по решению автора. Отклонённые находки записываются с причиной.
- **D-03:** Публикация в PR — действие от имени автора на GitHub. Агент показывает текст ревью и команду, публикует только после «да» автора. Атрибуции агента в тексте нет, это правило `AGENTS.md`.

**CI и блокировка мерджа (HW6-5)**

- **D-04:** Workflow `.github/workflows/ci.yml` запускается на каждый `pull_request` в `main` и на `push` в `main`. Job'ы:
  1. `checks`: `npm ci`, typecheck, lint, format:check, unit (`npm test`), `npm audit --audit-level=high --omit=dev`.
  2. `db`: Postgres 17 как service-контейнер, миграции, `npm run test:db`.
  3. `e2e`: Postgres как service-контейнер, Playwright с одним Chromium, `npm run test:e2e`, артефакт с отчётом при падении.
  Порядок job'ов и параллельность — на усмотрение планировщика. `test:db` и `e2e` используют одну базу `library_test` (ловушка `AGENTS.md`), поэтому в одном runner их нельзя запускать одновременно. Каждый job со своим service-контейнером изолирован.
- **D-05:** Пароли тестовой базы в CI — фиктивные значения прямо в workflow, а не секреты. База живёт только в runner. Файлы `.env*` агент не читает и не создаёт. Как `test:db` и e2e получают строку подключения (`LOCAL_ENV_FILE`, переменные окружения), выясняет researcher.
- **D-06:** Защиту `main` включает агент через `gh api` (`PUT /repos/Termogaz/otus-agents-library/branches/main/protection`). Порядок:
  1. Дождаться первого зелёного прогона, когда известны точные имена checks.
  2. Показать автору команду целиком и включить защиту только после его «да».
  Состав защиты:
  - required status checks: все job'ы CI, `strict: true`;
  - обязательный PR перед мерджем;
  - `enforce_admins: true`;
  - запрет force push и удаления ветки.
  Команда сохраняется в docs, чтобы шаг можно было повторить. — **Reversibility:** reversible — снимается тем же API, но до снятия автор сам не может мерджить без зелёного CI.
- **D-07:** Ship фазы: PR из `feat/hw6-production` в `main`. Мердж заблокирован до зелёного CI. Снимок зелёного пайплайна и экрана PR с блокировкой идёт в README. Это критерий оценки ДЗ.

**Деплой, health check, мониторинг, логи (HW6-6)**

- **D-08:** Health check двух уровней:
  - `GET /api/health` — liveness: процесс жив, без похода в БД, всегда быстрый. Его использует Docker healthcheck в `docker-compose.yml`. Сбой БД не должен делать api unhealthy и не должен останавливать web.
  - `GET /api/health/ready` — readiness: `SELECT 1` в БД с коротким таймаутом. При успехе 200, при сбое 503. Наружу не уходят детали ошибки: текст исключения, строка подключения, стек. Добавить ли в ответ версию или коммит, решает планировщик. Если добавить, то без секретов.
  Оба маршрута без авторизации, оба проходят через nginx. Порядок middleware должен позволять вызов без cookie и Origin. Сейчас `/api/health` стоит в `src/server/app.ts` около строки 117.
- **D-09:** Мониторинг — UptimeRobot, внешний бесплатный сервис. HTTP(S)-монитор на `https://otus-ai.silentharbor.ru/api/health/ready` с интервалом 5 минут, оповещение на почту автора. Публичная страница статуса даёт ссылку и снимок для README. Аккаунт и монитор заводит автор, агент даёт точные параметры. Регистрация во внешнем сервисе — действие автора.
- **D-10:** CD: workflow `deploy.yml` на `push` в `main`. В `main` попадают только мерджи через PR с зелёным CI (D-06). Шаги на VPS по SSH:
  1. `git pull` (fast-forward only).
  2. `docker compose up -d --build --wait`.
  3. Миграции через сервис `tools`: `dist/api/server/cli/migrate.js`. Как в README, `docker compose --profile tools run --rm tools ...`.
  4. Проверка `https://otus-ai.silentharbor.ru/api/health/ready` с повторами. Не 200 — workflow красный.
  Где запускать миграции относительно сборки, решает планировщик. Миграции 08 идемпотентны.
  Секреты GitHub заводит автор: отдельный deploy-ключ SSH только для деплоя, хост, пользователь, `known_hosts`. Пользователя деплоя и ключ на VPS тоже заводит автор (D-15/D-17 фазы 08). Агент даёт команды PowerShell или bash, сам на VPS ничего не запускает. Строгая проверка ключа хоста по `known_hosts` (без `StrictHostKeyChecking=no`). — **Reversibility:** reversible — workflow отключается или удаляется, ключ отзывается на VPS.
- **D-11:** Лог запросов — своя middleware без нового пакета. Одна JSON-строка в stdout на каждый запрос: время, метод, путь без query, статус, длительность в мс, код ошибки домена, если он есть. Не логируются: cookie, заголовок `Authorization`, тела запросов и ответов, пароли, токены, query-строка. Читается через `docker compose logs api`. Этот лог — материал для компетенции «анализ логов с AI». В README пример разбора лога агентом. Health-запросы мониторинга могут засорять лог. Пропускать ли их или писать реже, решает планировщик.

**Security-аудит (HW6-2)**

- **D-12:** OWASP: отдельный агент только на чтение, например `reviewer` или `gsd-security-auditor` с заданием по OWASP Top 10 2021. Он проходит весь код `src/`, `docker-compose.yml`, `Dockerfile`, nginx-конфиг и миграции по категориям A01–A10. Итог в `docs/security-audit.md`:
  - по каждой категории: что проверено (`файл:строка`), вердикт, находки с уровнем серьёзности;
  - сводная таблица для README.
  Critical и High исправляются в фазе через TDD: сначала тест, воспроизводящий уязвимость. Medium и Low исправляются или записываются как принятый риск с причиной. `docs/security-checklist.md` (hooks, фаза 1) не смешивать с аудитом приложения, на него можно сослаться.
- **D-13:** `npm audit`: находки high и critical исправляются через `npm audit fix` или обновление пакета. Любое изменение зависимостей, включая `audit fix`, — только с согласия автора на конкретный список пакетов (`AGENTS.md`). `--force` не применяется. Moderate и low идут в отчёт с оценкой применимости: prod или dev, достижимость. В CI шаг `npm audit --audit-level=high --omit=dev` (D-04). Порог только по prod-зависимостям. Для dev-зависимостей отдельный информационный прогон в отчёте.

**Тест-сьют (HW6-3)**

- **D-14:** Ставится `@vitest/coverage-v8` в dev-зависимости, точная версия под установленный vitest. Установка — только с согласия автора: checkpoint в плане перед установкой. Скрипт `npm run coverage`. Порога в CI нет, отчёт информационный. Цифра покрытия и ссылка на отчёт — в README.
- **D-15:** Error paths и границы добираются по отчёту покрытия: непокрытые ветки в `src/domain/` и `src/server/`. Отдельно — категории «слепых зон агентов» из задания:
  - error paths: 4xx и 5xx, сбой БД, невалидный вход по zod;
  - границы: лимит книг ровно на пороге и порог плюс один, срок выдачи ровно в момент `dueAt`, 0 экземпляров, пустые строки, максимальные длины;
  - конкурентность: гонка выдачи уже есть в 08-05.
  Матрица «категория → тесты» записывается в docs. Новые тесты бизнес-правил пишутся по TDD (`write-tests`). Существующие тесты не удаляются и не ослабляются.

**E2E агентом с браузером (HW6-4)**

- **D-16:** Агент проходит сценарии сам во встроенном браузере Claude (`mcp__Claude_Browser__*`) на проде https://otus-ai.silentharbor.ru/. Три сценария:
  1. Вход, выдача книги читателю, возврат.
  2. Отказ: превышен лимит или нет свободных экземпляров, видно сообщение об ошибке.
  3. AI-черновик или ошибочный вход. Какой из двух — решает планировщик. AI зависит от ключа DeepSeek на VPS.
  Протокол в docs: шаги, ожидаемое, фактическое, снимки экрана.
- **D-17:** Вход на проде: логин и пароль вводит автор сам в панели браузера. Агенту запрещено вводить пароли на production-хосте. Сценарии создают свои тестовые записи с явной меткой (например «E2E-агент …») и убирают их в конце: возвращают выданное, удаляют созданное, если у созданного нет истории выдач. Если удалить нельзя (`*_HAS_LOAN_HISTORY`), это записывается в протокол.
- **D-18:** Verify фазы прогоняет полный тест-сьют (`npm run check`) и `npm run test:e2e` Playwright. Это критерий оценки ДЗ. Агентный e2e на проде дополняет Playwright и не заменяет его.

### Claude's Discretion

- Разбиение на планы и волны, порядок PR. Предпочтительно: CI идёт рано, чтобы следующие изменения уже проходили через него. Решить, какой PR получает AI-ревью: минимум один, лучше финальный PR фазы.
- Имена job'ов CI, кеш npm и браузеров Playwright, таймауты, concurrency-группы.
- Формат ответа `/api/health/ready` и наличие в нём версии или коммита.
- Откат деплоя: есть ли простой путь «вернуть предыдущий коммит» и описать ли его в README.
- Снижение шума health-запросов в логе.
- Структура `docs/security-audit.md` и матрицы тестов.

### Deferred Ideas (OUT OF SCOPE)

- Починка hook `format-and-lint` на Windows (`spawnSync ... prettier ENOENT`) и незакоммиченные правки тестов hook'ов. Автор: «исправлять пока ничего не будем». Вне фазы 9.
- CLI смены пароля пользователя (пробел из 08-13) — не в ДЗ-6.
- semgrep или другой SAST в CI — рассмотрен и не выбран, достаточно агентного OWASP-аудита.
- Uptime Kuma на VPS и cron-workflow мониторинга — рассмотрены и не выбраны в пользу UptimeRobot.
- Порог покрытия в CI — не вводится, отчёт информационный.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| HW6-1 | Review-агент: минимум 1 PR прошёл независимое AI-ревью | Раздел «AI-ревью»: ревьюер не имеет `gh` в белом списке hook, diff берётся через `git diff main...HEAD`; публикация только основной сессией после «да» |
| HW6-2 | Security-аудит: OWASP и аудит зависимостей | Карта OWASP A01–A10 с уже найденными кандидатами; результат `npm audit` (prod: 6 уязвимостей, exit 1) и план исправления |
| HW6-3 | Тест-сьют с error paths и границами | Установка `@vitest/coverage-v8@5.0.5` (checkpoint), два отчёта покрытия, инвентарь существующих тестов и матрица пробелов |
| HW6-4 | E2E агентом с браузером, 2-3 сценария | Протокол из 3 сценариев на проде, ограничения D-17, чистка тестовых записей |
| HW6-5 | CI: GitHub Actions на каждый PR, мердж заблокирован | `ci.yml` (job'ы, service-контейнеры, env), payload защиты ветки, порядок включения |
| HW6-6 | Деплой, health check, мониторинг | `/api/health/ready`, JSON-лог, `deploy.yml` по SSH, параметры UptimeRobot |
| HW6-README | README: прод, снимок пайплайна, итоги аудита | Список артефактов и снимков, структура раздела «Модуль 6» |
| HW6-GSD | Полный GSD-цикл: verify (сьют и e2e), ship (PR с блокировкой) | Порядок волн и PR, критерии verify |
</phase_requirements>

## Summary

Фаза не вводит продуктовой функциональности: это инфраструктура вокруг готового приложения. Ключевая техническая работа сводится к пяти вещам: (1) `ci.yml` с тремя job'ами, где `test:db` и e2e получают БД через service-контейнер Postgres 17 и только две переменные окружения (`TEST_DATABASE_URL`, `TEST_MIGRATION_DATABASE_URL`), а миграции применяют сами `globalSetup` обеих сьют; (2) защита `main` одним `gh api PUT` с `required_approving_review_count: 0` и `enforce_admins: true`; (3) два маленьких изменения сервера (readiness-маршрут и JSON-лог) по существующему образцу собственных middleware; (4) `deploy.yml` на обычном `ssh` со строгим `known_hosts`; (5) отчёты (аудит, покрытие, протокол e2e, README).

Три факта меняют план по сравнению с наивным прочтением CONTEXT. Во-первых, `npm audit --audit-level=high --omit=dev` **уже сейчас завершается с кодом 1** (6 prod-уязвимостей, из них 1 critical и 1 high): включённый в CI шаг был бы красным с первого прогона, поэтому исправление зависимостей (с согласия автора, D-13) должно предшествовать этому шагу либо шаг добавляется отдельным коммитом после исправления. Во-вторых, агент `reviewer` не может вызвать `gh` (его нет в белом списке hook `reviewer-readonly`), поэтому «`gh pr diff`» из D-01 исполняется основной сессией или заменяется `git diff main...HEAD` внутри ревьюера. В-третьих, в `main` нет ни защиты, ни `.github/`, а ветка `feat/hw6-production` ещё не опубликована: для раннего CI нужен ранний push и PR, оба действия в `ask` у `settings.json`.

**Primary recommendation:** идти тремя PR: `feat/hw6-ci` (только `ci.yml`, затем защита `main`), `feat/hw6-health-deploy` (ready, лог, `deploy.yml`, чтобы первый деплой сразу проверял новый `/api/health/ready`), и финальный `feat/hw6-production` (аудит, тесты, отчёты, README) как ship-PR с AI-ревью; зависимости и `@vitest/coverage-v8` ставить только после явного согласия автора.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Liveness `/api/health` | API / Backend | Docker healthcheck | Процесс жив, без БД; потребитель — healthcheck compose |
| Readiness `/api/health/ready` | API / Backend | Database / Storage | Проверка `SELECT 1` через пул; снаружи читает UptimeRobot и deploy.yml |
| Лог запросов | API / Backend | — | Middleware Express до всех маршрутов, пишет в stdout, читает `docker compose logs` |
| Защита `main`, CI | GitHub (внешняя платформа) | — | Branch protection и Actions живут вне репозитория кода |
| Автодеплой | GitHub Actions runner | VPS (Docker Compose) | Runner только запускает команды по SSH; сборка и миграции на VPS |
| Мониторинг | Внешний сервис (UptimeRobot) | CDN / Static (Caddy, nginx как путь) | Запрос идёт Caddy → nginx → api |
| Покрытие и матрица тестов | Test tooling | — | Vitest v8; отчёты в `coverage/`, не в git |
| Агентный e2e | Browser agent | Production | Встроенный браузер Claude на проде; пароль вводит автор |
| Заголовки безопасности (A05) | CDN / Static (Caddy на хосте, nginx) | API / Backend | Express их не ставит; что отдаёт Caddy — вне репозитория |

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| GitHub Actions (`actions/checkout`) | v7.0.1 (2026-07-20) | Получение кода в runner | Последний релиз по `gh api repos/actions/checkout/releases/latest` [VERIFIED: gh api, этот сеанс] |
| `actions/setup-node` | v7.2.0 (2026-12-02) | Node и кеш npm | `cache: npm` встроен [VERIFIED: gh api] |
| `actions/upload-artifact` | v7.0.2 (2026-10-07) | Артефакт с отчётом Playwright | [VERIFIED: gh api] |
| Postgres service-контейнер | `postgres:17-alpine` | БД для `db` и `e2e` | Та же версия, что в `docker-compose.yml` (`image: postgres:17-alpine`) [VERIFIED: docker-compose.yml:47] |
| Vitest | 5.0.5 (установлен) | unit и db сьюты | Уже в проекте [VERIFIED: npm ls, этот сеанс] |
| Playwright | 1.64.1 (установлен) | e2e | Уже в проекте |

Версии actions: пинить по major (`@v7`) для начала; пин по SHA возможен, но `sha_pinning_required: false` в настройках репозитория [VERIFIED: gh api repos/.../actions/permissions, этот сеанс], поэтому это решение планировщика, а не требование (см. A08 в карте OWASP).

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `@vitest/coverage-v8` | 5.0.5 (точное совпадение с vitest 5.0.5) | Отчёт покрытия | D-14, только после согласия автора [VERIFIED: npm view, peerDependencies `vitest: 5.0.5`] |
| `gh` CLI | локальный | Защита ветки, PR, ревью | Только по «да» автора, мутирующие команды в `ask` |
| UptimeRobot | внешний сервис | Монитор ready | Заводит автор (D-09) |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Plain `ssh` в deploy.yml | сторонний action `appleboy/ssh-action` | Новая поставка кода в доверенный контур и секреты; plain `ssh` из runner хватает и проще проверить `known_hosts` |
| Один `package.json`-скрипт `coverage` | два скрипта `coverage` и `coverage:db` | Слияние покрытий двух конфигов в документации Vitest не описано; два каталога надёжнее |
| `docker exec ... init-roles.sh` | `psql` из образа runner | Образ ubuntu-24.04 содержит PostgreSQL 16.16, но наличие `psql` в PATH не подтверждено [ASSUMED]; скрипт ролей уже есть в репозитории |

**Installation (только после согласия автора, checkpoint:human-verify):**

```bash
env -u http_proxy -u https_proxy -u HTTP_PROXY -u HTTPS_PROXY npm install --save-dev --save-exact @vitest/coverage-v8@5.0.5
```

**Version verification:** `npm view @vitest/coverage-v8 version` (latest 5.1.2 от 2026-11-25), `peerDependencies: vitest 5.0.5` у версии 5.0.5, опубликована 2026-10-15, репозиторий vitest-dev/vitest, postinstall отсутствует [VERIFIED: npm view, этот сеанс]. Установленный vitest — 5.0.5, значит ставить именно 5.0.5, а не latest.

## Package Legitimacy Audit

| Package | Registry | Age | Downloads | Source Repo | Verdict | Disposition |
|---------|----------|-----|-----------|-------------|---------|-------------|
| `@vitest/coverage-v8` | npm | версия 5.0.5 от 2026-10-15; пакет многолетний | ~73M/нед | github.com/vitest-dev/vitest | SUS (reason `too-new`, относится к latest 5.1.2 от 2026-11-25) | Flagged — planner must add checkpoint:human-verify (и так требуется D-14) |

**Packages removed due to [SLOP] verdict:** none
**Packages flagged as suspicious [SUS]:** `@vitest/coverage-v8` — вердикт вызван свежестью релиза, а не отсутствием репозитория; пакет входит в монорепозиторий Vitest, имя подтверждено официальной документацией Vitest (provider `v8`). Планировщик вставляет `checkpoint:human-verify` перед установкой; это совпадает с требованием D-14 и `AGENTS.md`.

Других npm-пакетов фаза не устанавливает. GitHub Actions (`actions/*`) — не npm-пакеты.

## Architecture Patterns

### System Architecture Diagram

```text
Разработчик --push--> feat/* --PR--> GitHub
                                      |
                       pull_request / push main
                                      v
              +---------------- ci.yml (3 job'а параллельно) ----------------+
              | checks: npm ci > typecheck > lint > format:check > npm test  |
              |         > npm audit --omit=dev --audit-level=high            |
              | db:     postgres:17 service > роли (init-roles.sh) > test:db |
              | e2e:    postgres:17 service > роли > playwright install      |
              |         > npm run test:e2e > upload-artifact (при падении)   |
              +--------------------------+-----------------------------------+
                                         | зелёные checks: checks, db, e2e
                                         v
                    branch protection main (strict, enforce_admins, PR обязателен)
                                         | merge (squash)
                                         v
                    push main --> deploy.yml (concurrency: deploy)
                                         | ssh (key + known_hosts из secrets)
                                         v
   VPS: git pull --ff-only > docker compose build > up -d postgres --wait
        > tools migrate.js > up -d --build --wait
                                         |
                                         v
   curl --retry https://otus-ai.silentharbor.ru/api/health/ready  (не 200 = красный)

Запрос пользователя / UptimeRobot --> Caddy(хост) --> nginx :8080 --> api :3000
   api: requestLog (первым) > cors > originCheck > json > /api/health (liveness)
        > /api/health/ready (SELECT 1, 200 / 503 DB_UNAVAILABLE) > auth > маршруты > 404 > handleError
   Docker healthcheck --> /api/health (liveness, БД не трогает)
   stdout api: одна JSON-строка на запрос --> docker compose logs api
```

### Recommended Project Structure

```text
.github/workflows/
├── ci.yml            # checks, db, e2e
└── deploy.yml        # push main → SSH
src/server/
├── request-log.ts    # своя middleware (по образцу cors.ts, origin-check.ts)
├── health.ts         # (опционально) маршрут ready и тип HealthProbe
tests/unit/
├── request-log.test.ts
├── health-ready.test.ts
└── workflows.test.ts # текстовые проверки ci.yml и deploy.yml (без YAML-парсера)
docs/
├── security-audit.md
├── test-matrix.md
├── agent-e2e-protocol.md
├── branch-protection.md   # команда gh api и payload
└── screenshots/hw6-*.png
```

### Pattern 1: Job `db` с Postgres service-контейнером и ролями проекта

**What:** Service-контейнер стартует до `checkout`, поэтому смонтировать `init-roles.sh` в `/docker-entrypoint-initdb.d` нельзя. Роли и базы создаются отдельным шагом тем же скриптом, который использует `docker-compose.yml`.

**When to use:** jobs `db` и `e2e`. Каждый job получает собственный контейнер, поэтому общая `library_test` из ловушки `AGENTS.md` в CI не конфликтует.

**Example:**

```yaml
# Source: структура по docs.github.com (service containers), роли — docker/postgres/init-roles.sh проекта
db:
  name: db
  runs-on: ubuntu-latest
  timeout-minutes: 15
  services:
    postgres:
      image: postgres:17-alpine
      env:
        POSTGRES_PASSWORD: ci-postgres-password   # фиктивный, D-05
      ports:
        - 5432:5432
      options: >-
        --health-cmd "pg_isready -U postgres"
        --health-interval 5s --health-timeout 5s --health-retries 10
  env:
    TEST_DATABASE_URL: postgres://library_api:ci-api-password@localhost:5432/library_test
    TEST_MIGRATION_DATABASE_URL: postgres://library_owner:ci-owner-password@localhost:5432/library_test
  steps:
    - uses: actions/checkout@v7
    - uses: actions/setup-node@v7
      with: { node-version: 24, cache: npm }
    - run: npm ci
    - name: Роли и базы тестовой Postgres
      run: |
        docker cp docker/postgres/init-roles.sh "${{ job.services.postgres.id }}:/tmp/init-roles.sh"
        docker exec -e POSTGRES_USER=postgres \
          -e LIBRARY_OWNER_PASSWORD=ci-owner-password \
          -e LIBRARY_API_PASSWORD=ci-api-password \
          "${{ job.services.postgres.id }}" sh /tmp/init-roles.sh
    - run: npm run test:db
```

Заметки: `job.services.<id>.id` — идентификатор контейнера в контексте job [CITED: docs.github.com, workflows contexts]; локальный сокет внутри официального образа postgres работает без пароля для `psql -U postgres` [ASSUMED: типичная конфигурация образа, в этом сеансе не запускалось]. Запасной вариант: `PGHOST=localhost PGPASSWORD=… psql` на runner, если `psql` в PATH.

### Pattern 2: Строка подключения и `LOCAL_ENV_FILE` (ответ на D-05)

`loadLocalEnv()` читает `.env`, **не перезаписывает** уже заданные переменные, а отсутствие файла — не ошибка [VERIFIED: src/server/env-file.ts, цитата из резюме: `LOCAL_ENV_FILE='.env'`, `loadLocalEnv` не перезаписывает заданное]. Тестам нужны только переменные окружения job: `TEST_DATABASE_URL` (роль `library_api`, база `library_test`) и `TEST_MIGRATION_DATABASE_URL` (роль `library_owner`, база `library_test`). Имя базы должно оканчиваться на `_test` (`assertTestDatabase`). Отдельный `db:migrate` в CI не нужен: `tests/db/global-setup.ts` и `tests/e2e/global-setup.ts` сами вызывают `migrate(client, {dir: db/migrations})` под владельцем. В `e2e` `playwright.config.ts` сам подставляет `STORAGE=postgres` и `DATABASE_URL=TEST_DATABASE_URL` в `webServer.env`; `E2E_BASE_URL` в CI **не задавать** (он переключает на режим «против внешнего адреса»): в `playwright.config.ts` проверка `if (!testDatabaseUrl && !process.env['E2E_BASE_URL'])` [VERIFIED: playwright.config.ts:7-12]. Логины и пароли e2e имеют значения по умолчанию в `tests/fixtures/accounts.ts` (читаются из `E2E_*` с дефолтами).

### Pattern 3: Job `e2e`

То же, что `db`, плюс:

```yaml
    - run: npx playwright install --with-deps chromium
    - run: npm run test:e2e
    - uses: actions/upload-artifact@v7
      if: failure()
      with:
        name: playwright-report
        path: |
          playwright-report/
          test-results/
        retention-days: 7
```

`webServer` запускает `npm run dev` (API :3000 и UI :5173, `reuseExistingServer: false`) — порты на runner свободны. Прокси-ловушки `AGENTS.md` на runner нет. Кеш браузеров (`~/.cache/ms-playwright`) — по желанию; без кеша скачивание Chromium занимает десятки секунд, поэтому для начала не кешировать [ASSUMED]. Шрифты Google в CI блокируются самим конфигом (без `E2E_REAL_FONT`), поэтому сеть не нужна.

### Pattern 4: Защита `main` (payload для `gh api`)

```bash
gh api -X PUT repos/Termogaz/otus-agents-library/branches/main/protection --input docs/branch-protection.json
```

```json
{
  "required_status_checks": {
    "strict": true,
    "checks": [{ "context": "checks" }, { "context": "db" }, { "context": "e2e" }]
  },
  "enforce_admins": true,
  "required_pull_request_reviews": { "required_approving_review_count": 0 },
  "restrictions": null,
  "allow_force_pushes": false,
  "allow_deletions": false
}
```

Источник: REST «Update branch protection»: обязательные поля верхнего уровня `required_status_checks`, `enforce_admins`, `required_pull_request_reviews`, `restrictions` (nullable); `required_approving_review_count` допускает 0 [CITED: docs.github.com/en/rest/branches/branch-protection]. Имя контекста check равно `name:` job'а: именно эти имена будут в списке после первого зелёного прогона, поэтому защиту включают после него (D-06). Поле `app_id` в `checks` не указывать: тогда GitHub выбирает приложение, которое недавно присылало этот check (GitHub Actions имеет app_id 15368) [ASSUMED: из знаний, в этом сеансе не проверялось на живом API]. Поля `contexts` (старый формат) deprecated.

Критичные следствия:
- `required_approving_review_count: 0` обязателен для одиночного автора: при `1` автор не сможет смерджить собственный PR, а `enforce_admins: true` лишает обхода.
- Workflow `ci.yml` **без `paths:`-фильтров**: иначе required check для PR, не затрагивающего пути, останется pending и мердж заблокируется навсегда.
- `strict: true` требует актуальной базы: после каждого мерджа в `main` открытые PR нужно обновлять (`gh pr update-branch` или кнопка).
- После включения защиты прямой `git push` в `main` невозможен, любой коммит (включая `docs/memory.md`) идёт через PR. Это совпадает с `AGENTS.md`.
- Текущее состояние: `main` не защищена (GET protection → 404 «Branch not protected»), rulesets `[]`, secrets 0, deploy keys `[]` [VERIFIED: gh api, этот сеанс].

### Pattern 5: Readiness-маршрут

**What:** добавить в `AppDeps` необязательный `readiness?: () => Promise<void>`; `PostgresStorage` получает метод `ping()` (`select 1` через пул с собственным таймаутом ≈ 2000 мс через `Promise.race`, «хвостовое» отклонение отдельно гасить). В режиме JSON `readiness` не задан и маршрут отвечает 200. Слои соблюдены: интерфейс в `server`, домен не затронут.

```typescript
// Эскиз; форма — по образцу существующего кода app.ts (строки 117-119)
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});
app.get('/api/health/ready', async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    await readiness?.();
    res.json({ status: 'ok' });
  } catch {
    // Детали ошибки наружу не уходят (D-08); код тот же, что в api-spec.md
    res.locals['errorCode'] = 'DB_UNAVAILABLE';
    res.status(503).json({ code: 'DB_UNAVAILABLE' });
  }
});
```

Рекомендации (prescriptive): ответ 200 — `{ "status": "ok" }` без версии и коммита (минимум информации, вариант с версией не нужен для ДЗ); ответ 503 — `{ "code": "DB_UNAVAILABLE" }` — тот же формат и код, что уже описаны в разделе «Общие ошибки» спеки (`503 DB_BUSY/DB_UNAVAILABLE`), поэтому тест `defines every error code used in routes` пройдёт без новых кодов. Маршрут стоит на месте существующего `/api/health` (до `createAuthRouter`), то есть без cookie; Origin проверяется только на POST/PATCH/DELETE, GET проходит без него [VERIFIED: src/server/app.ts:102-119, чтение этого сеанса].

Синхронизация документов и тестов (обязательно):
- `docs/api-spec.md`: новая строка таблицы `GET /api/health/ready`, роли `anon, reader, librarian`, успех 200, ошибка `503 DB_UNAVAILABLE`; обновить число «19 маршрутов» в тексте.
- `tests/unit/api-spec.test.ts`: тест `keeps login anonymous only` исключает только `/api/health` и `/api/auth/login` [VERIFIED: tests/unit/api-spec.test.ts:51-57, цитата: `if (route.path === '/api/health' || route.path === '/api/auth/login') continue;`]. Для нового маршрута в исключение добавить `/api/health/ready` (это не ослабление: это те же публичные health-маршруты).
- `tests/db/access-matrix.test.ts` обходит все строки спеки и пропускает anon-маршруты; проверить, что новая строка не ломает обход [VERIFIED по резюме чтения этого сеанса].
- Docker healthcheck в `docker-compose.yml` остаётся на `/api/health` (liveness) [VERIFIED: docker-compose.yml:27, цитата: `test: ['CMD', 'wget', '-qO-', 'http://localhost:3000/api/health']`].
- Тесты: unit с фиктивным `readiness`, который отклоняется (ожидать 503 и отсутствие текста исключения в теле), и db-тест на реальном пуле; `tests/unit/health.test.ts` ожидает `{status:'ok'}` и остаётся зелёным.

### Pattern 6: JSON-лог запросов

**What:** `src/server/request-log.ts` — middleware первой в цепочке (до `corsMiddleware`), чтобы логировались preflight и 403 от `originCheck`. Запись — по событию `res.on('finish')`.

```typescript
// Эскиз
export function requestLog(write: (line: string) => void = (l) => process.stdout.write(l + '\n')) {
  return (req: Request, res: Response, next: NextFunction) => {
    const start = process.hrtime.bigint();
    res.on('finish', () => {
      const ms = Number(process.hrtime.bigint() - start) / 1e6;
      const path = req.originalUrl.split('?')[0]; // query не логируется (D-11)
      write(JSON.stringify({
        time: new Date().toISOString(),
        method: req.method,
        path,
        status: res.statusCode,
        durationMs: Math.round(ms),
        ...(res.locals['errorCode'] ? { errorCode: res.locals['errorCode'] } : {}),
      }));
    });
    next();
  };
}
```

Как получить код ошибки: в `handleError` (src/server/app.ts:303-326, цитата: `res.status(error.status).json({ code: error.code, details: error.details });`) перед ответом записать `res.locals['errorCode']` для всех четырёх веток (ApiError, bodyParserError, httpErrorFromDatabase, 500). Для 500 писать `INTERNAL_ERROR` или код `StorageError`, **без** текста исключения; полная ошибка и так уходит в `console.error(error)` (строка 322) — это существующее поведение, оставить.

Решения (prescriptive):
- Время — `new Date()` внутри middleware допустимо: правило `now: Date` в `AGENTS.md` относится к правилам домена; для тестируемости сделать `now` и `write` параметрами фабрики.
- Шум: не писать health-запросы с 2xx (`/api/health`, `/api/health/ready`); писать при статусе ≥ 400. Docker healthcheck бьёт каждые 10 с (≈8640 строк в сутки), монитор — раз в 5 минут.
- Путь берётся из `originalUrl` (при `app.use`-монтировании `req.path` обрезается). `JSON.stringify` экранирует управляющие символы — защита от log injection.
- Не логировать: заголовки, cookie, тела, IP, query. Тест: запрос с `Cookie`, `Authorization` и `?token=secret` — в выводе этих строк нет.
- Использовать `process.stdout.write`, а не `console.log`: подтверждение того, что ESLint-правила `no-console` в проекте нет, не получено [ASSUMED]; `process.stdout.write` безопасен в обоих случаях.

### Pattern 7: `deploy.yml` по SSH

```yaml
name: deploy
on:
  push:
    branches: [main]
  workflow_dispatch:
concurrency:
  group: deploy
  cancel-in-progress: false
permissions:
  contents: read
jobs:
  deploy:
    runs-on: ubuntu-latest
    timeout-minutes: 20
    steps:
      - name: SSH-доступ
        run: |
          install -m 700 -d ~/.ssh
          printf '%s\n' "$DEPLOY_SSH_KEY" > ~/.ssh/deploy_key
          chmod 600 ~/.ssh/deploy_key
          printf '%s\n' "$DEPLOY_KNOWN_HOSTS" > ~/.ssh/known_hosts
        env:
          DEPLOY_SSH_KEY: ${{ secrets.DEPLOY_SSH_KEY }}
          DEPLOY_KNOWN_HOSTS: ${{ secrets.DEPLOY_KNOWN_HOSTS }}
      - name: Выкладка
        run: |
          ssh -i ~/.ssh/deploy_key -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes \
            "${{ secrets.DEPLOY_USER }}@${{ secrets.DEPLOY_HOST }}" 'bash -s' <<'REMOTE'
          set -euo pipefail
          cd "$HOME/library"        # путь к клону на VPS — параметр, см. Open Questions
          git pull --ff-only
          docker compose build api tools web
          docker compose up -d postgres --wait
          docker compose --profile tools run --rm tools dist/api/server/cli/migrate.js
          docker compose up -d --build --wait
          REMOTE
      - name: Проверка readiness
        run: curl --fail --silent --show-error --retry 10 --retry-delay 5 --retry-all-errors https://otus-ai.silentharbor.ru/api/health/ready
```

Порядок миграций (решение, которое CONTEXT оставил планировщику): **сборка → postgres → миграции → `up -d --wait`**. Тогда новый api никогда не стартует на старой схеме; миграции идемпотентны (advisory lock и checksum, `src/server/postgres/migrate.js`), поэтому повторный запуск безопасен. `tools` и `api` собираются из одного `target: api`, второй сборочный проход берётся из кеша слоёв. Рабочий каталог на VPS — параметр (переменная репозитория или секрет), не хардкод.

Безопасность деплоя: ключ только для деплоя; `StrictHostKeyChecking=yes` и `known_hosts` из секрета (строка от `ssh-keyscan` или из `~/.ssh/known_hosts` автора); на VPS можно ограничить ключ в `authorized_keys` (`restrict`, `command=` на скрипт выкладки) [ASSUMED: решение автора]. `concurrency` без отмены исключает два параллельных деплоя. `permissions: contents: read`. Файлы с секретами в логах не печатать.

Откат: простой и проверяемый путь — `git revert <merge-commit>` отдельным PR через CI, и деплой повторится сам; прямой `git checkout <sha>` на VPS ломает `git pull --ff-only`. Описать в README одной строкой.

### Anti-Patterns to Avoid

- **Фильтры `paths:` в `ci.yml`:** required check зависнет pending на PR без совпадающих путей.
- **Один `e2e`+`db` job с общей `library_test`:** гонка за базу; в одном runner их нельзя запускать одновременно.
- **`StrictHostKeyChecking=no` и `ssh-keyscan` прямо в workflow:** ключ хоста берётся на лету от атакующего; `known_hosts` только из секрета.
- **`npm audit fix --force`:** запрещено D-13.
- **Новая зависимость вместо middleware** (morgan, pino-http, helmet без согласия): D-11 и `AGENTS.md`.
- **Health с `SELECT 1` в Docker healthcheck:** сбой БД сделал бы api unhealthy и остановил web (`depends_on: service_healthy`).
- **Ослабление тестов ради зелёного CI** (`.skip`, `retries`-костыли, `eslint-disable`): запрещено `AGENTS.md`.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Роли и базы в CI | свой SQL в workflow | `docker/postgres/init-roles.sh` через `docker cp` + `docker exec` | Один источник правды: те же роли, что на проде и в dev (`library_owner`/`library_api`, grant, права connect) |
| Миграции в CI | отдельный шаг `db:migrate` | `globalSetup` обеих сьют | Уже применяют миграции под владельцем и проверяют имя `*_test` |
| Покрытие | собственный подсчёт строк | `@vitest/coverage-v8` | Ветви, branches и HTML-отчёт из коробки |
| Блокировка мерджа | скрипт-проверка в workflow | Branch protection + required checks | Единственный механизм, который блокирует кнопку мерджа |
| SSH-клиент в Actions | сторонний action | `ssh` runner'а + `known_hosts` из секрета | Меньше доверенного кода |
| Ожидание готовности сервиса | цикл sleep в bash | `docker compose up --wait`, `curl --retry --retry-all-errors` | Встроенные повторы и коды выхода |

**Key insight:** вся фаза собирается из готовых механизмов платформы и уже существующих артефактов проекта; самописными остаются только две небольшие middleware, и обе по образцу `cors.ts`/`origin-check.ts`.

## Runtime State Inventory

Фаза не переименовывает и не мигрирует данные. Раздел опущен по правилам шаблона. Единственное «состояние вне git», которое фаза создаёт или требует: секреты GitHub (SSH-ключ, хост, пользователь, `known_hosts`, путь), монитор UptimeRobot и (после «да» автора) защита ветки `main`. Всё это — действия автора или команды с подтверждением (см. Open Questions).

## Common Pitfalls

### Pitfall 1: Первый прогон `checks` красный из-за `npm audit`
**What goes wrong:** шаг `npm audit --omit=dev --audit-level=high` падает с кодом 1.
**Why it happens:** в prod-дереве сейчас 6 уязвимостей (4 moderate, 1 high, 1 critical) [VERIFIED: `npm audit --omit=dev --audit-level=high`, этот сеанс, exit 1]. High: `body-parser` 2.3.0 (GHSA-27r3-jxmh-p828, DoS; диапазон `>=2.0.0 <2.4.0`, фикс 2.4.0; `express` 5.3.0 требует `^2.3.0`, поэтому обновление лок-файла semver-совместимо). Critical: `cross-spawn` 7.0.6 (Windows-only command injection, GHSA-ghv9-86vm-4v8m и др.; достижим через `shadcn`, на Linux-VPS недостижим). Moderate: `minimatch` 10.2.6 и цепочка `@ts-morph/common` → `ts-morph` → `shadcn`.
**How to avoid:** порядок планов: (1) план исправления зависимостей с checkpoint автора на **конкретный список** (`body-parser`, `cross-spawn`, `minimatch` и т.п.), без `--force`; (2) шаг audit в `ci.yml` добавляется отдельным коммитом после исправления; до исправления шаг не добавлять (блокирующий шаг был бы красным, а информационный с `continue-on-error: true` противоречит D-13).
**Warning signs:** `shadcn ^4.23.0` лежит в `dependencies` [VERIFIED: package.json], поэтому весь его граф попадает в prod-образ (`npm ci --omit=dev`) и в prod-аудит. Перенос `shadcn` в `devDependencies` убрал бы cross-spawn/minimatch из prod-аудита — решение автора (изменение зависимостей).

### Pitfall 2: Первый запуск unit-сьюта на Linux
**What goes wrong:** тесты hooks (`format-and-lint`, `protect-files`, `reviewer-readonly`, `session-start`, `pre-compact`) ни разу не запускались на ubuntu runner.
**Why it happens:** в HEAD они вызывают `node_modules/.bin/tsx` через `spawnSync` — рассчитаны на Linux/WSL, на Windows один из них красный (известно). Локальные незакоммиченные правки лишь переводят на `node tsx/dist/cli.mjs` под Windows и **не должны попасть в ветку** (deferred).
**How to avoid:** считать первый CI-прогон проверкой гипотезы «на Linux все 741 тест зелёные» [ASSUMED: локально 740 passed и 1 failed — только известный Windows-тест]; заложить в план петлю «прочитать лог → исправить код, не тест». `protect-files.test.ts` вызывает `git check-ignore -q .envrc`, поэтому нужен `.git`: `actions/checkout` его создаёт. Не коммитить правки тестов hooks из рабочего дерева.
**Warning signs:** падения только в `tests/unit/*hook*` или `session-start` на runner.

### Pitfall 3: Две базы `library_test`
**What goes wrong:** `db` и `e2e` в одном job делят базу.
**How to avoid:** отдельные job'ы, у каждого свой service-контейнер [CITED: docs.github.com, service containers: контейнер живёт в рамках job].

### Pitfall 4: Service-контейнер без нужных ролей
**What goes wrong:** `postgres:17-alpine` в service создаёт только пользователя `postgres`; без шага ролей `globalSetup` падает на подключении `library_owner`.
**How to avoid:** шаг из Pattern 1 до `npm run test:db`/`test:e2e`; healthcheck через `options` (иначе шаг ролей стартует раньше готовности).

### Pitfall 5: Имена required checks не совпадают
**What goes wrong:** защита ждёт check, которого нет, и мердж навсегда заблокирован; либо наоборот.
**How to avoid:** фиксировать `name:` job'ов (`checks`, `db`, `e2e`), включать защиту после первого прогона, брать имена из `gh pr checks`/Actions. Не использовать matrix (имена меняются).

### Pitfall 6: Блокировка собственного мерджа
**What goes wrong:** `enforce_admins: true` + `required_approving_review_count: 1` — автор не может смерджить.
**How to avoid:** 0 одобряющих (Pattern 4). Независимое ревью обеспечивается агентом `reviewer` (D-01), а не правилами GitHub.

### Pitfall 7: Агент `reviewer` не вызывает `gh`
**What goes wrong:** D-01 говорит о `gh pr diff`, но белый список hook `reviewer-readonly` разрешает только `npm run check`, e2e, `ls`, `cat/head/tail/wc`, `git status|diff|log|show`, `git branch` (чтение) [VERIFIED: .claude/hooks/reviewer-readonly.ts, прочитано в этом сеансе; `gh` в списке отсутствует].
**How to avoid:** ревьюер получает `git diff main...feat/<ветка>` внутри себя либо diff, сохранённый основной сессией; публикует отчёт в PR основная сессия командой `gh pr comment`/`gh pr review --comment` после «да» автора (D-03). Hook на Windows не проверялся [ASSUMED], проект по `AGENTS.md` живёт в WSL.

### Pitfall 8: `push` и PR в `ask`
**What goes wrong:** `origin/feat/hw6-production` не опубликована, а `git push`, `gh pr create`, `gh pr merge` в `ask` `settings.json`.
**How to avoid:** в плане явные шаги «спросить автора»; ранний push нужен, чтобы CI запустился.

### Pitfall 9: Деплой на VPS без клона
**What goes wrong:** `git pull --ff-only` предполагает, что на VPS есть клон репозитория и права на чтение. Репозиторий публичный, значит HTTPS-клон работает без ключей, но то, что каталог проекта на VPS — именно клон, в репозитории не зафиксировано.
**How to avoid:** первым шагом деплой-плана автор подтверждает путь и состояние клона (Open Question 2).

### Pitfall 10: Деплой запускается до зелёного CI
**What goes wrong:** `deploy.yml` стоит на `push` в `main`, но параллельно идёт CI на тот же push.
**How to avoid:** защита `main` гарантирует, что в `main` попадает только PR с зелёным CI; прямые push невозможны (enforce_admins). До включения защиты `deploy.yml` в `main` не вливать.

## Code Examples

### Расширение `ci.yml`: job `checks`

```yaml
# Source: структура ci.yml — решение фазы (D-04); версии actions подтверждены gh api (этот сеанс)
name: ci
on:
  pull_request:
    branches: [main]
  push:
    branches: [main]
concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: true
permissions:
  contents: read
jobs:
  checks:
    name: checks
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 24
          cache: npm
      - run: npm ci
      - run: npm run typecheck
      - run: npm run lint
      - run: npm run format:check
      - run: npm test
      - run: npm audit --audit-level=high --omit=dev   # добавить после исправления зависимостей
```

Node 24: образ ubuntu-24.04 по умолчанию содержит Node 22.23.5 (в кеше 22.23.5, 24.22.3, 26.13.1) [CITED: github.com/actions/runner-images, ubuntu-24.04, image 20261129.29.1], а Dockerfile проекта собирает на `node:24-alpine`, локально Node 24.22.1; поэтому `node-version: 24` через `setup-node` (при этом `engines.node >=22` формально допускает и 22). `.nvmrc` в проекте нет [VERIFIED: ls]; можно использовать `node-version-file`, но это новый файл — не нужен.

### Покрытие Vitest

```typescript
// vite.config.ts → test.coverage (unit)
test: {
  include: ['tests/unit/**/*.test.ts'],
  coverage: {
    provider: 'v8',
    include: ['src/domain/**', 'src/server/**'],   // без include не видны непокрытые файлы
    reporter: ['text', 'html', 'json-summary'],
  },
}
```

```jsonc
// package.json scripts
"coverage": "vitest run --coverage",
"coverage:db": "vitest run --config vitest.db.config.ts --coverage --coverage.reportsDirectory=coverage/db"
```

Источник: документация Vitest по coverage (`provider: 'v8'`, `coverage.include`; опции `all` нет; слияние отчётов разных конфигов в документации не описано, поэтому два отдельных отчёта) [CITED: vitest.dev/guide/coverage]. Имя репортёра `json-summary` и флаг `--coverage.reportsDirectory` — из знаний, проверить при установке [ASSUMED]. Каталог `coverage/` уже в `.gitignore`, `.prettierignore` и ESLint ignores [VERIFIED: чтение этих файлов в этом сеансе]. Изменение `vite.config.ts` и `package.json` scripts — разрешённое (не ослабляет проверки), но выполняется после согласия на установку пакета.

### Защита ветки: порядок

1. После первого зелёного прогона: `gh pr checks <N>` — сверить имена.
2. Показать автору команду целиком и `docs/branch-protection.json`.
3. После «да»: `gh api -X PUT repos/Termogaz/otus-agents-library/branches/main/protection --input docs/branch-protection.json`.
4. Проверка: `gh api repos/Termogaz/otus-agents-library/branches/main/protection` и снимок страницы PR «Merging is blocked».
5. Откат: `gh api -X DELETE repos/Termogaz/otus-agents-library/branches/main/protection`.

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| `required_status_checks.contexts` | `checks: [{context, app_id}]` | `contexts` помечено deprecated в REST-документации | Использовать `checks` без `app_id` |
| `actions/checkout@v4` и старые major | v7.0.1 / setup-node v7.2.0 / upload-artifact v7.0.2 | 2026 | Брать актуальные major из таблицы стека |
| `all: true` в coverage | явный `coverage.include` | Vitest 3+ | Без `include` непокрытые файлы не попадают в отчёт |

**Deprecated/outdated:**
- `required_status_checks.contexts`: заменено `checks`.
- Сторонние actions для SSH: не нужны для одного `ssh`-вызова.

## Карта OWASP Top 10 (2021) для аудита (D-12)

Агент-аудитор проходит все категории; ниже предварительные факты, найденные при чтении кода, чтобы план сразу назначил проверки и TDD-тесты. Вердикты — задача аудита, не этого исследования.

| Категория | Что уже видно в коде (кандидаты проверки) |
|-----------|-------------------------------------------|
| A01 Broken Access Control | RLS FORCE на books, readers, loans, users; `requireRole` по колонке «Роли» спеки; читатель видит только свои выдачи (08-08, 12 проб). Проверить IDOR по `:id`, доступ читателя к чужим выдачам, health без cookie, 404-каскад `/api` |
| A02 Cryptographic Failures | scrypt для паролей, в БД sha256 токена сессии, cookie `library_session` httpOnly, `sameSite lax`, `secure=req.secure` (при `TRUST_PROXY=1`). Проверить HSTS на Caddy, TLS на хосте (вне репозитория), хранение секретов в compose |
| A03 Injection | запросы через `pg` (проверить параметризацию во всех файлах `postgres/`), zod на входе, `withoutNul`, лимиты `MAX_TEXT_LENGTH=500`, `MAX_COPIES=10_000` [VERIFIED: src/server/input-limits.ts:5-6, цитата: `export const MAX_TEXT_LENGTH = 500; export const MAX_COPIES = 10_000;`]; `express.json()` без явного `limit` — лимит по умолчанию (100 КБ, [ASSUMED: значение по умолчанию body-parser]) |
| A04 Insecure Design | `LoginLimiter` (5 неудач за 15 минут на логин+адрес, 30 на адрес), квота AI `AI_DAILY_LIMIT`, транзакционная гонка выдачи |
| A05 Security Misconfiguration | **Кандидат Medium:** Express не отключает `X-Powered-By` и не ставит заголовки безопасности (в `src/server` нет `helmet`, `x-powered-by`, CSP: поиск по этому сеансу пустой); nginx ставит только `X-Content-Type-Options nosniff` [VERIFIED: docker/nginx.conf по резюме чтения]; CSP, X-Frame-Options, HSTS, Referrer-Policy — только если их выставляет Caddy (проверить `curl -I` на проде). Порт Postgres наружу не публикуется, web только на `127.0.0.1:8080` [VERIFIED: docker-compose.yml:37-38] |
| A06 Vulnerable Components | `npm audit` prod: 6 (см. Pitfall 1); dev: до 14 всего; `shadcn` в `dependencies` |
| A07 Identification and Authentication Failures | пароль 12-128 символов [VERIFIED: src/server/auth/auth.ts:135, цитата: `const passwordField = z.string().min(12).max(128);`], лимитер входа; нет CLI смены пароля (известный пробел, вне фазы); проверить различимость ответов «нет логина»/«неверный пароль» и время ответа |
| A08 Software and Data Integrity Failures | CI/CD: actions без пина по SHA, `sha_pinning_required: false`; `npm ci` по lockfile; deploy-ключ и `known_hosts`; целостность миграций (checksum) |
| A09 Security Logging and Monitoring Failures | до фазы лога запросов нет; после — JSON-лог и UptimeRobot. Проверить, логируются ли неудачные входы и отказы 403/429 (по запросному логу: да, по статусу и коду) |
| A10 SSRF | единственный исходящий вызов — `fetch(DEEPSEEK_URL)` с константным URL `https://api.deepseek.com/chat/completions` и таймаутом 15 с [VERIFIED: src/server/ai/book-draft.ts:8, цитата: `const DEEPSEEK_URL = 'https://api.deepseek.com/chat/completions';`]; пользовательский ввод в URL не попадает |

Исправления Critical/High — через TDD (тест первым, `write-tests`); `docs/security-audit.md` — отдельный документ, не смешивать с `docs/security-checklist.md`.

## Матрица error paths и границ (D-15): инвентарь и пробелы

Инвентарь существующих тестов (названия `it(`, прочитаны в этом сеансе):

| Категория | Уже есть | Вероятные пробелы (проверить по отчёту покрытия) |
|-----------|----------|---------------------------------------------------|
| Граница лимита | `issues loan when reader is one book below the limit`, `rejects loan when reader reached the limit`, `rejects the fourth loan when reader reached the limit` (db), `applies custom loan policy` | порог плюс один при нескольких параллельных запросах одного читателя (конкурентность по лимиту, не по экземплярам) |
| Граница срока | `is not overdue exactly at the due time`, `is overdue right after the due time` | выдача и возврат точно в `dueAt` через API с подменённым `now` |
| 0 экземпляров | `returns zero instead of negative when copies were written off` (domain), `copiesField min(1)` в zod | PATCH книги `copies: 0`, `copies` = `MAX_COPIES` и `MAX_COPIES + 1`, `COPIES_BELOW_ACTIVE_LOANS` ровно на границе (есть `allows copies equal to active loans`) |
| Пустые и длинные строки | `rejects a book with invalid fields`, `rejects a reader without contact`, `rejects blank loan id` | значение ровно 500 и 501 символ, строка из одних пробелов (`trim`), символ NUL (22021) через HTTP |
| 4xx | 404 на неизвестные книга/читатель/выдача, 400 `INVALID_JSON`, 413, 415, 409 (`*_HAS_LOAN_HISTORY`) | единый обход всех кодов из спеки (если ещё нет) |
| 5xx и сбой БД | `responds 500 with the storage error code when the data file is corrupted`, `pg-errors` (9 тестов), `hides database error text from the response body`, `db-timeouts` (3) | маршрут readiness при падении пула; 500 `INTERNAL_ERROR` без утечки текста |
| Конкурентность | гонка выдачи последней копии и гонка возврата (db, 08-05) | гонка двух выдач одному читателю на пороге лимита |
| Невалидный вход zod | `rejects loan without bookId`, `rejects malformed JSON body` | query-параметры `loanQuery` с пустыми значениями, неверные типы |

Количество `it(` по файлам: unit — `api` 20, `api-crud` 14, `loans` 24, `catalog` 8, `json-file-repository` 12, `config` 17, `cors` 12, `login-limiter` 13, `pg-errors` 9, `ai-book-draft` 16, `body-parser-errors` 4, `health` 1; db — `api-crud` 20, `api-loans` 10, `auth-http` 18, `access-matrix` 8, `rls` 14, `users` 15, `import` 8, `migrate` 6, `db-timeouts` 3, `postgres-storage` 3, `ai-book-draft` 5 [VERIFIED: grep по тестам, этот сеанс]. Домен целиком (`loans.ts`, `catalog.ts`, `types.ts`) прочитан: все его ветки уже имеют тесты по названиям; основной прирост покрытия ожидается в `src/server` (ветки `handleError`, `auth`, `config`). Точный список пробелов даёт `npm run coverage`: итог записать в `docs/test-matrix.md`.

## Агентный e2e на проде (D-16, D-17)

Три сценария, предложение для плана:
1. **Выдача и возврат:** автор вводит логин и пароль в панели; агент создаёт книгу «E2E-агент …» и читателя «E2E-агент …», выдаёт, проверяет статус и срок, возвращает; затем удаляет читателя и книгу (если `*_HAS_LOAN_HISTORY`, записывает в протокол: у выданных и возвращённых записей есть история, удаление невозможно).
2. **Отказ:** книга с 1 экземпляром, вторая выдача — `NO_FREE_COPIES` с текстом ошибки (проще лимита: достаточно одной книги и двух читателей; лимит требует 4 выдач).
3. **Ошибочный вход** (рекомендация вместо AI): не зависит от ключа DeepSeek и квоты `AI_DAILY_LIMIT`, не требует пароля автора для проверки ошибки (агент вводит заведомо неверный пароль не от учётки: это не ввод реального пароля, но формально «ввод пароля на production-хосте» запрещён D-17 — поэтому сценарий проводит **автор**, агент фиксирует результат; либо взять AI-черновик, если ключ на VPS задан). Решение — за планировщиком и автором; в протоколе явно указать, кто вводил.

Ограничения: агент не вводит пароли на проде (D-17); инструмент — `mcp__Claude_Browser__*` (встроенный браузер, не Playwright MCP); снимки в `docs/screenshots/hw6-agent-e2e-*.png`; протокол `docs/agent-e2e-protocol.md` (шаги, ожидаемое, фактическое, снимок). Проверка `GET https://otus-ai.silentharbor.ru/api/health` через локальный прокси в этом сеансе не дала ответа (curl вернул только `HTTP/1.1 200 Connection established` туннеля), поэтому доступность прода этим сеансом не подтверждена [ASSUMED: из README и STATE следует, что прод работает].

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node.js | всё | ✓ | v24.22.1 (локально) | — |
| npm | установка, audit | ✓ | 11.19.1 | — |
| Docker | `npm run test:db`, `npm run check`, e2e локально | не проверено в этом сеансе (`docker info` не запускался; Environment notes: «может не работать») | — | CI гоняет те же сьюты на runner |
| `gh` CLI | защита ветки, PR, ревью | ✓ (GET-запросы к API выполнены) | — | — |
| GitHub Actions | CI/CD | ✓ включены (`allowed_actions: all`) | — | — |
| SSH-доступ к VPS | deploy.yml | не проверялось | — | команды формирует агент, выполняет автор |
| UptimeRobot | HW6-6 | действие автора | — | — |
| MCP playwright, postgres | — | ✗ (CONNECTION_CLOSED) | — | для этой фазы не нужны |

**Missing dependencies with no fallback:** deploy-секреты GitHub, существование клона на VPS, аккаунт UptimeRobot — всё закрывается автором, до этого шаги деплоя блокируются.
**Missing dependencies with fallback:** Docker локально — `test:db` и e2e в этом случае проверяются в CI (но AGENTS.md требует `npm run check` локально: сказать автору).

## Validation Architecture

### Test Framework

| Property | Value |
|----------|-------|
| Framework | Vitest 5.0.5 (unit и db), Playwright 1.64.1 (e2e) |
| Config file | `vite.config.ts` (блок `test`, `include: ['tests/unit/**/*.test.ts']`), `vitest.db.config.ts`, `playwright.config.ts` |
| Quick run command | `npx vitest run tests/unit/<file>.test.ts` |
| Full suite command | `npm run check` (typecheck, lint, format:check, `npm test`, `npm run test:db`) и `npm run test:e2e` |

### Phase Requirements → Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| HW6-6 | `/api/health/ready` 200 при живой БД, 503 `DB_UNAVAILABLE` без деталей | unit + db | `npx vitest run tests/unit/health-ready.test.ts` | ❌ Wave 0 |
| HW6-6 | Лог: одна JSON-строка на запрос, без cookie, Authorization, query, тел | unit | `npx vitest run tests/unit/request-log.test.ts` | ❌ Wave 0 |
| HW6-6 | Спека содержит `GET /api/health/ready`, anon-исключение | unit | `npx vitest run tests/unit/api-spec.test.ts` | ✅ править |
| HW6-5 | `ci.yml` без `paths:`, job'ы `checks/db/e2e`, нет секретов в тексте; `deploy.yml` без `StrictHostKeyChecking=no` | unit (текстовые проверки) | `npx vitest run tests/unit/workflows.test.ts` | ❌ Wave 0 |
| HW6-3 | Границы и error paths (матрица) | unit/db | `npm test`, `npm run test:db` | частично ✅ |
| HW6-3 | Отчёт покрытия строится | smoke | `npm run coverage` | ❌ после установки пакета |
| HW6-2 | `npm audit` prod без high+ | smoke | `npm audit --omit=dev --audit-level=high` | ✅ (сейчас красный) |
| HW6-4 | Протокол агентного e2e | manual-only | — | ручной: агент и автор, снимки |
| HW6-GSD | verify | full | `npm run check` и `npm run test:e2e` | ✅ |

Текстовые проверки workflow: YAML-парсера среди прямых зависимостей нет (пакет `yaml` лежит в `node_modules` транзитивно, импортировать его нельзя без согласия); использовать регулярные выражения по тексту файла, как другие тесты проекта читают `docker/nginx.conf`.

### Sampling Rate
- **Per task commit:** `npx vitest run tests/unit/<файл>.test.ts`
- **Per wave merge:** `npm run check` (нужен `npm run db:up`)
- **Phase gate:** `npm run check` и `npm run test:e2e` зелёные, зелёный CI на PR, прежде чем `/gsd-verify-work`

### Wave 0 Gaps
- [ ] `tests/unit/health-ready.test.ts` — HW6-6
- [ ] `tests/unit/request-log.test.ts` — HW6-6
- [ ] `tests/unit/workflows.test.ts` — HW6-5
- [ ] `@vitest/coverage-v8@5.0.5` — установка после checkpoint автора
- [ ] правка `tests/unit/api-spec.test.ts` (исключение для ready)

## Security Domain

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | да (аудит и сценарий неверного входа) | scrypt, `LoginLimiter`, httpOnly-cookie — уже есть |
| V3 Session Management | да (аудит) | sha256 токена в БД, `SameSite=Lax`, `secure=req.secure` |
| V4 Access Control | да (аудит A01) | RLS FORCE, `requireRole`, `originCheck` |
| V5 Input Validation | да | zod на границе server, лимиты полей, `withoutNul` |
| V6 Cryptography | да (аудит A02) | `crypto.scrypt`, `sha256` — ничего самописного; TLS на Caddy |
| V14 Configuration | да (A05, секреты CI) | фиктивные пароли в CI, секреты деплоя только в GitHub Secrets, без `.env*` |

### Known Threat Patterns for Express + Postgres + GitHub Actions

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Утечка секретов в лог запросов | Information Disclosure | Белый список полей лога; тест на отсутствие cookie, Authorization, query |
| Утечка деталей БД через `/api/health/ready` | Information Disclosure | Ответ только `{code}`; детали — в `console.error` |
| MITM при деплое (подмена ключа хоста) | Spoofing / Tampering | `known_hosts` из секрета, `StrictHostKeyChecking=yes` |
| Компрометация deploy-ключа | Elevation of Privilege | Ключ только для деплоя; ограничение `command=` на VPS; отзыв ключа |
| Подмена стороннего action (supply chain) | Tampering | Только `actions/*`; решение о пине по SHA — за автором; `permissions: contents: read` |
| Лог-инъекция через путь | Tampering | `JSON.stringify` экранирует управляющие символы |
| DoS через health-эндпоинт | DoS | Короткий таймаут `SELECT 1`; лимит на nginx только для login |

## Open Questions

1. **Структура PR и веток**
   - Что известно: D-07 фиксирует ship-PR `feat/hw6-production → main`; Claude's Discretion просит CI «как можно раньше». `main` без защиты, `.github/` нет.
   - Что неясно: готов ли автор к трём PR (`feat/hw6-ci`, `feat/hw6-health-deploy`, `feat/hw6-production`).
   - Рекомендация: три PR (см. Summary); `deploy.yml` вливать только вместе с ready-маршрутом и после появления секретов; AI-ревью — на финальном PR.

2. **Клон репозитория на VPS**
   - Что известно: прод на Docker Compose, Caddy на хосте, `docker compose` запускается из каталога проекта.
   - Что неясно: каталог — git-клон ли, под каким пользователем, какой путь, есть ли отдельный пользователь для деплоя.
   - Рекомендация: автор присылает путь и результат `git -C <путь> remote -v` и `git status`; путь в workflow — параметр.

3. **Исправление зависимостей**
   - Что известно: prod-аудит красный (6), `fixAvailable: true` у всех; `body-parser` фиксируется semver-совместимо до 2.4.0.
   - Что неясно: достаточно ли `npm audit fix` для `cross-spawn` в цепочке `shadcn` (нужен ≥7.1.1; последняя версия 8.0.0 — major); переносить ли `shadcn` в `devDependencies`.
   - Рекомендация: checkpoint с конкретным списком пакетов; предпочесть `shadcn` → `devDependencies`, если его нет в рантайме (проверить `grep` импортов `shadcn` в `src/`).

4. **Какой третий сценарий агентного e2e** — AI-черновик (зависит от ключа DeepSeek на VPS) или ошибочный вход (пароль всё равно вводит автор). Рекомендация: ошибочный вход как гарантированный, AI — по желанию.

5. **Установка `@vitest/coverage-v8`** — требует «да» автора (D-14); без неё HW6-3 не получает отчёт.

6. **Версия и коммит в ответе ready** — рекомендация: не добавлять (минимум раскрытия).

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | `app_id` GitHub Actions = 15368, поле можно опустить (auto-select) | Pattern 4 | Required check может не сопоставиться; проверить после включения GET-ом |
| A2 | `docker exec` внутри service-контейнера postgres подключается `psql -U postgres` без пароля по локальному сокету | Pattern 1 | Шаг ролей падает; запасной путь — `psql` с `PGHOST=localhost`, `PGPASSWORD` |
| A3 | На ubuntu runner все unit-тесты (включая тесты hooks) проходят | Pitfall 2 | Первый CI красный; нужен цикл исправления кода |
| A4 | Кеш браузеров Playwright не нужен | Pattern 3 | Дольше e2e на десятки секунд |
| A5 | Имя репортёра `json-summary` и флаг `--coverage.reportsDirectory` в Vitest 5 | Code Examples | Скрипт `coverage:db` не отработает; поправить по документации при установке |
| A6 | `express.json()` по умолчанию ограничивает тело 100 КБ | OWASP A03 | Для аудита; проверить в документации body-parser |
| A7 | В ESLint-конфиге нет `no-console` | Pattern 6 | Нет, так как предложен `process.stdout.write` |
| A8 | Прод `/api/health` доступен (из README и STATE; в этом сеансе curl через прокси не прошёл) | Агентный e2e | Сценарии на проде невозможны |
| A9 | Каталог проекта на VPS — git-клон, доступный на `git pull --ff-only` | Pattern 7 | Деплой упадёт на первом шаге |
| A10 | Hook `reviewer-readonly` на Windows работает (tsx из `node_modules/.bin`) | Pitfall 7 | Ревьюер не стартует; запускать из WSL |
| A11 | Образ ubuntu-24.04 содержит `psql` в PATH | Alternatives | Запасной путь ролей недоступен |
| A12 | `pull_request` триггерит workflow и для draft PR | Summary/PR-порядок | Ранний CI на draft не запустится; открывать PR не как draft |

## Sources

### Primary (HIGH confidence)
- Файлы проекта, прочитанные в этом сеансе: `09-CONTEXT.md`, `docs/homework-6.md`, `package.json`, `src/server/app.ts`, `src/server/input-limits.ts`, `src/server/storage.ts`, `src/server/config.ts`, `src/server/env-file.ts`, `playwright.config.ts`, `vitest.db.config.ts`, `tests/db/global-setup.ts`, `tests/e2e/global-setup.ts`, `docker-compose.yml`, `docker/postgres/init-roles.sh`, `docker/nginx.conf`, `Dockerfile`, `README.md` (раздел выкладки), `.claude/agents/reviewer.md`, `.claude/hooks/reviewer-readonly.ts`, `tests/unit/api-spec.test.ts`, `src/domain/*`
- `gh api` (GET): защита `main`, rulesets, secrets, deploy keys, Actions permissions, релизы actions (checkout v7.0.1, setup-node v7.2.0, upload-artifact v7.0.2, cache v6.1.0)
- `npm view`, `npm audit`, `npm test`, `tsc`, `eslint`, `prettier --check` — локально, этот сеанс
- docs.github.com: REST branch protection; service containers

### Secondary (MEDIUM confidence)
- vitest.dev: guide/coverage (v8 provider, `coverage.include`)
- github.com/actions/runner-images: ubuntu-24.04 (Node, PostgreSQL, Docker)

### Tertiary (LOW confidence)
- Знания об `app_id` GitHub Actions, поведении сокета postgres-образа, репортёре `json-summary` — помечены `[ASSUMED]` в журнале допущений

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — версии подтверждены реестром и `gh api`
- Architecture: MEDIUM-HIGH — паттерны выведены из прочитанного кода; Linux-прогон тестов и роль-шаг CI не запускались
- Pitfalls: HIGH для найденных в коде и аудите, MEDIUM для поведения runner

**Research date:** 2026-12-07
**Valid until:** 2026-12-21 для версий actions и аудита (быстро меняются), 30 дней для остального
