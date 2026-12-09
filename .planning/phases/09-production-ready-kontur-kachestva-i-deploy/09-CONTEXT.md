# Phase 9: Production Ready: контур качества и деплой - Context

**Gathered:** 2026-12-07
**Status:** Ready for planning

<domain>
## Phase Boundary

Фаза закрывает ДЗ-6 (`docs/homework-6.md`): существующее приложение (Express 5 + PostgreSQL 17 + React, прод на VPS
https://otus-ai.silentharbor.ru/) проходит полный контур качества и выводится в production с автоматикой.

Фаза поставляет:

1. Независимое AI-ревью минимум одного PR с отчётом в самом PR на GitHub.
2. Security-аудит: OWASP Top 10 по коду и `npm audit` по зависимостям, отчёт в `docs/security-audit.md`.
3. Тест-сьют с явным покрытием error paths и границ, отчёт покрытия.
4. E2E агентом с браузером по 3 ключевым сценариям на проде, протокол со снимками.
5. CI в GitHub Actions на каждый PR и защиту `main`: мердж заблокирован до зелёного CI.
6. Автодеплой на VPS по SSH после мерджа, health check двух уровней, внешний мониторинг UptimeRobot,
   JSON-лог запросов API.
7. README «Модуль 6»: ссылка на прод, снимок зелёного пайплайна, итоги аудита.

Новой продуктовой функциональности в фазе нет. Изменения кода приложения ограничены health check,
логом запросов и исправлением находок аудита и ревью.

</domain>

<decisions>
## Implementation Decisions

### AI-ревью PR (HW6-1)

- **D-01:** Ревьюер — существующий агент `reviewer` из `.claude/agents/reviewer.md`. Он работает только на чтение
  и запускается в чистом контексте, без истории сессии, которая писала код. На вход он получает diff PR
  (`gh pr diff <N>`) и правила `AGENTS.md`. Отчёт публикуется в PR через `gh pr review --comment`
  или `gh pr comment`: находки по уровням Critical, Warning и Info с указанием `файл:строка`.
- **D-02:** Находки Critical и Warning исправляются коммитами в том же PR. Затем в PR публикуется ответ:
  что исправлено и каким коммитом. Info исправляются по решению автора. Отклонённые находки записываются
  с причиной.
- **D-03:** Публикация в PR — действие от имени автора на GitHub. Агент показывает текст ревью и команду,
  публикует только после «да» автора. Атрибуции агента в тексте нет, это правило `AGENTS.md`.

### CI и блокировка мерджа (HW6-5)

- **D-04:** Workflow `.github/workflows/ci.yml` запускается на каждый `pull_request` в `main`
  и на `push` в `main`. Job'ы:
  1. `checks`: `npm ci`, typecheck, lint, format:check, unit (`npm test`), `npm audit --audit-level=high --omit=dev`.
  2. `db`: Postgres 17 как service-контейнер, миграции, `npm run test:db`.
  3. `e2e`: Postgres как service-контейнер, Playwright с одним Chromium, `npm run test:e2e`, артефакт с отчётом при падении.
  Порядок job'ов и параллельность — на усмотрение планировщика. `test:db` и `e2e` используют одну базу
  `library_test` (ловушка `AGENTS.md`), поэтому в одном runner их нельзя запускать одновременно.
  Каждый job со своим service-контейнером изолирован.
- **D-05:** Пароли тестовой базы в CI — фиктивные значения прямо в workflow, а не секреты. База живёт только
  в runner. Файлы `.env*` агент не читает и не создаёт. Как `test:db` и e2e получают строку подключения
  (`LOCAL_ENV_FILE`, переменные окружения), выясняет researcher.
- **D-06:** Защиту `main` включает агент через `gh api` (`PUT /repos/Termogaz/otus-agents-library/branches/main/protection`).
  Порядок:
  1. Дождаться первого зелёного прогона, когда известны точные имена checks.
  2. Показать автору команду целиком и включить защиту только после его «да».
  Состав защиты:
  - required status checks: все job'ы CI, `strict: true`;
  - обязательный PR перед мерджем;
  - `enforce_admins: true`;
  - запрет force push и удаления ветки.
  Команда сохраняется в docs, чтобы шаг можно было повторить. — **Reversibility:** reversible — снимается тем же API, но до снятия автор сам не может мерджить без зелёного CI.
- **D-07:** Ship фазы: PR из `feat/hw6-production` в `main`. Мердж заблокирован до зелёного CI. Снимок
  зелёного пайплайна и экрана PR с блокировкой идёт в README. Это критерий оценки ДЗ.

### Деплой, health check, мониторинг, логи (HW6-6)

- **D-08:** Health check двух уровней:
  - `GET /api/health` — liveness: процесс жив, без похода в БД, всегда быстрый. Его использует Docker healthcheck
    в `docker-compose.yml`. Сбой БД не должен делать api unhealthy и не должен останавливать web.
  - `GET /api/health/ready` — readiness: `SELECT 1` в БД с коротким таймаутом. При успехе 200, при сбое 503.
    Наружу не уходят детали ошибки: текст исключения, строка подключения, стек. Добавить ли в ответ версию
    или коммит, решает планировщик. Если добавить, то без секретов.
  Оба маршрута без авторизации, оба проходят через nginx. Порядок middleware должен позволять вызов без cookie
  и Origin. Сейчас `/api/health` стоит в `src/server/app.ts` около строки 117.
- **D-09:** Мониторинг — UptimeRobot, внешний бесплатный сервис. HTTP(S)-монитор на
  `https://otus-ai.silentharbor.ru/api/health/ready` с интервалом 5 минут, оповещение на почту автора.
  Публичная страница статуса даёт ссылку и снимок для README. Аккаунт и монитор заводит автор, агент даёт
  точные параметры. Регистрация во внешнем сервисе — действие автора.
- **D-10:** CD: workflow `deploy.yml` на `push` в `main`. В `main` попадают только мерджи через PR с зелёным CI (D-06).
  Шаги на VPS по SSH:
  1. `git pull` (fast-forward only).
  2. `docker compose up -d --build --wait`.
  3. Миграции через сервис `tools`: `dist/api/server/cli/migrate.js`. Как в README, `docker compose --profile tools run --rm tools ...`.
  4. Проверка `https://otus-ai.silentharbor.ru/api/health/ready` с повторами. Не 200 — workflow красный.
  Где запускать миграции относительно сборки, решает планировщик. Миграции 08 идемпотентны.
  Секреты GitHub заводит автор: отдельный deploy-ключ SSH только для деплоя, хост, пользователь, `known_hosts`.
  Пользователя деплоя и ключ на VPS тоже заводит автор (D-15/D-17 фазы 08). Агент даёт команды PowerShell
  или bash, сам на VPS ничего не запускает. Строгая проверка ключа хоста по `known_hosts`
  (без `StrictHostKeyChecking=no`). — **Reversibility:** reversible — workflow отключается или удаляется, ключ отзывается на VPS.
- **D-11:** Лог запросов — своя middleware без нового пакета. Одна JSON-строка в stdout на каждый запрос:
  время, метод, путь без query, статус, длительность в мс, код ошибки домена, если он есть. Не логируются:
  cookie, заголовок `Authorization`, тела запросов и ответов, пароли, токены, query-строка. Читается через
  `docker compose logs api`. Этот лог — материал для компетенции «анализ логов с AI». В README пример разбора
  лога агентом. Health-запросы мониторинга могут засорять лог. Пропускать ли их или писать реже, решает планировщик.

### Security-аудит (HW6-2)

- **D-12:** OWASP: отдельный агент только на чтение, например `reviewer` или `gsd-security-auditor` с заданием
  по OWASP Top 10 2021. Он проходит весь код `src/`, `docker-compose.yml`, `Dockerfile`, nginx-конфиг и
  миграции по категориям A01–A10. Итог в `docs/security-audit.md`:
  - по каждой категории: что проверено (`файл:строка`), вердикт, находки с уровнем серьёзности;
  - сводная таблица для README.
  Critical и High исправляются в фазе через TDD: сначала тест, воспроизводящий уязвимость. Medium и Low
  исправляются или записываются как принятый риск с причиной. `docs/security-checklist.md` (hooks, фаза 1)
  не смешивать с аудитом приложения, на него можно сослаться.
- **D-13:** `npm audit`: находки high и critical исправляются через `npm audit fix` или обновление пакета.
  Любое изменение зависимостей, включая `audit fix`, — только с согласия автора на конкретный список пакетов
  (`AGENTS.md`). `--force` не применяется. Moderate и low идут в отчёт с оценкой применимости:
  prod или dev, достижимость. В CI шаг `npm audit --audit-level=high --omit=dev` (D-04). Порог только
  по prod-зависимостям. Для dev-зависимостей отдельный информационный прогон в отчёте.

### Тест-сьют (HW6-3)

- **D-14:** Ставится `@vitest/coverage-v8` в dev-зависимости, точная версия под установленный vitest.
  Установка — только с согласия автора: checkpoint в плане перед установкой. Скрипт `npm run coverage`.
  Порога в CI нет, отчёт информационный. Цифра покрытия и ссылка на отчёт — в README.
- **D-15:** Error paths и границы добираются по отчёту покрытия: непокрытые ветки в `src/domain/` и
  `src/server/`. Отдельно — категории «слепых зон агентов» из задания:
  - error paths: 4xx и 5xx, сбой БД, невалидный вход по zod;
  - границы: лимит книг ровно на пороге и порог плюс один, срок выдачи ровно в момент `dueAt`,
    0 экземпляров, пустые строки, максимальные длины;
  - конкурентность: гонка выдачи уже есть в 08-05.
  Матрица «категория → тесты» записывается в docs. Новые тесты бизнес-правил пишутся по TDD (`write-tests`).
  Существующие тесты не удаляются и не ослабляются.

### E2E агентом с браузером (HW6-4)

- **D-16:** Агент проходит сценарии сам во встроенном браузере Claude (`mcp__Claude_Browser__*`) на проде
  https://otus-ai.silentharbor.ru/. Три сценария:
  1. Вход, выдача книги читателю, возврат.
  2. Отказ: превышен лимит или нет свободных экземпляров, видно сообщение об ошибке.
  3. AI-черновик или ошибочный вход. Какой из двух — решает планировщик. AI зависит от ключа DeepSeek на VPS.
  Протокол в docs: шаги, ожидаемое, фактическое, снимки экрана.
- **D-17:** Вход на проде: логин и пароль вводит автор сам в панели браузера. Агенту запрещено вводить пароли
  на production-хосте. Сценарии создают свои тестовые записи с явной меткой (например «E2E-агент …»)
  и убирают их в конце: возвращают выданное, удаляют созданное, если у созданного нет истории выдач.
  Если удалить нельзя (`*_HAS_LOAN_HISTORY`), это записывается в протокол.
- **D-18:** Verify фазы прогоняет полный тест-сьют (`npm run check`) и `npm run test:e2e` Playwright. Это критерий
  оценки ДЗ. Агентный e2e на проде дополняет Playwright и не заменяет его.

### Claude's Discretion

- Разбиение на планы и волны, порядок PR. Предпочтительно: CI идёт рано, чтобы следующие изменения уже
  проходили через него. Решить, какой PR получает AI-ревью: минимум один, лучше финальный PR фазы.
- Имена job'ов CI, кеш npm и браузеров Playwright, таймауты, concurrency-группы.
- Формат ответа `/api/health/ready` и наличие в нём версии или коммита.
- Откат деплоя: есть ли простой путь «вернуть предыдущий коммит» и описать ли его в README.
- Снижение шума health-запросов в логе.
- Структура `docs/security-audit.md` и матрицы тестов.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Задание и план

- `docs/homework-6.md` — текст ДЗ-6: 6 пунктов, требования к README, критерии оценки (полный GSD-цикл, verify с тест-сьютом и e2e, ship с PR, заблокированным до зелёного CI).
- `.planning/ROADMAP.md` §Phase 9 — Goal и требования HW6-1..HW6-6, HW6-README, HW6-GSD.
- `AGENTS.md` — правила проекта: слои, TDD, запреты (зависимости без согласия, `.env*`, отключение проверок, коммиты в `main`, `push --force`), Conventional Commits на русском, без атрибуции агента, ловушки окружения (прокси для npm и e2e, общая база `library_test`).

### Решения прошлых фаз

- `.planning/phases/08-bekend-na-postgresql-s-ai-agentom/08-CONTEXT.md` — D-01..D-17: Postgres и роли, RLS, вход и сессии, CORS, AI-квота, деплой на VPS (секреты и команды на VPS — за автором).
- `.planning/STATE.md` §Decisions — решения 07-09 (VPS, Docker Compose, Caddy, один домен) и 08-xx (миграции, импорт, чек-лист D-13 на публичном адресе).

### Код и инфраструктура

- `docker-compose.yml` — сервисы postgres, api (healthcheck `wget /api/health`), web (nginx на `127.0.0.1:8080`), tools (профиль) для миграций и CLI.
- `docker-compose.dev.yml` — dev-переопределения для `npm run db:up`.
- `Dockerfile` — сборка api и web.
- `playwright.config.ts`, `tests/e2e/global-setup.ts` — запуск e2e: setup-проект, storageState, очистка только базы `*_test`.
- `vitest.db.config.ts` — конфиг `test:db`.
- `src/server/app.ts` — сборка Express-приложения, текущий `/api/health` около строки 117, порядок middleware (CORS, originCheck, сессии).
- `src/server/index.ts` — старт сервера, сейчас логируется только запуск.
- `src/server/cli/migrate.ts`, `src/server/cli/import.ts`, `src/server/cli/create-user.ts` — CLI для деплоя.
- `README.md` — разделы деплоя на VPS (команды compose, миграции и create-user через tools, строки около 320–340). Сюда добавляется «Модуль 6».
- `docs/api-spec.md` — спека API (19 маршрутов). Новый `/api/health/ready` добавить сюда.
- `docs/architecture.md` — схема данных и архитектура.
- `docs/security-checklist.md` — чек-лист безопасности hooks (фаза 1). Не путать с аудитом приложения.
- `.claude/agents/reviewer.md` — агент-ревьюер только на чтение (D-01).

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets

- Агент `reviewer` (`.claude/agents/reviewer.md`): готовый ревьюер на чтение для AI-ревью PR и OWASP-прохода.
- Healthcheck в `docker-compose.yml` уже вызывает `/api/health`. Liveness остаётся совместимым, readiness добавляется рядом.
- Сервис `tools` с профилем в compose: миграции и CLI на VPS без tsx, по `dist/api/server/cli/*.js`. Используется в deploy-workflow.
- Чек-лист D-13 (Playwright против `E2E_BASE_URL`, фаза 07-08 и 08-13) прогоняется на публичном адресе и годится как smoke после деплоя.
- `npm run check` уже объединяет typecheck, lint, format:check, unit и test:db. CI повторяет его по job'ам.
- Скилл `write-tests` — TDD для правил домена и маршрутов при добивке error paths.

### Established Patterns

- Ожидаемые отказы — типизированные коды ошибок, API отвечает `4xx` с кодом. Лог запросов берёт код отсюда.
- Своя middleware вместо пакета: CORS и originCheck в 08-09. Лог запросов делается так же.
- Секреты и команды на VPS — за автором. Агент только формирует команды (08 D-15/D-17).
- Dev-зависимости фиксируются точной версией (07-01, 07-10), установка — с согласия автора.
- e2e и test:db используют базу `library_test`. Global-setup очищает только базу с суффиксом `_test`.

### Integration Points

- `src/server/app.ts`: новые маршруты health и middleware лога. Лог подключается до остальных маршрутов, health вызывается без cookie и Origin.
- `.github/workflows/` — каталога пока нет. Новые `ci.yml` и `deploy.yml`.
- GitHub repo `Termogaz/otus-agents-library` (публичный, `main` без защиты): branch protection, секреты деплоя.
- VPS: `git pull` в каталоге проекта, compose, Caddy на хосте проксирует на `127.0.0.1:8080`.
- UptimeRobot: внешний монитор на `/api/health/ready` через Caddy и nginx.

</code_context>

<specifics>
## Specific Ideas

- Прод: https://otus-ai.silentharbor.ru/, монитор UptimeRobot — на `/api/health/ready`.
- Защита ветки — через `gh api` с `enforce_admins: true`, команда сохраняется в docs.
- Снимки для README: зелёный пайплайн Actions, PR с блокировкой мерджа до зелёного CI, страница статуса UptimeRobot, протокол агентного e2e.
- В README итоги аудита таблицей: OWASP A01–A10 с вердиктами и `npm audit` до и после.
- Пример анализа JSON-лога агентом: компетенция «читать и анализировать логи ошибок с помощью AI».

</specifics>

<deferred>
## Deferred Ideas

- Починка hook `format-and-lint` на Windows (`spawnSync ... prettier ENOENT`) и незакоммиченные правки тестов hook'ов. Автор: «исправлять пока ничего не будем». Вне фазы 9.
- CLI смены пароля пользователя (пробел из 08-13) — не в ДЗ-6.
- semgrep или другой SAST в CI — рассмотрен и не выбран, достаточно агентного OWASP-аудита.
- Uptime Kuma на VPS и cron-workflow мониторинга — рассмотрены и не выбраны в пользу UptimeRobot.
- Порог покрытия в CI — не вводится, отчёт информационный.

</deferred>

---

*Phase: 09-production-ready-kontur-kachestva-i-deploy*
*Context gathered: 2026-12-07*
