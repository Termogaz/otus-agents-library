# Библиотека

Веб-приложение библиотеки: книги с несколькими экземплярами, читатели, выдача и возврат,
лимит книг на читателя, срок выдачи, просрочка и продление. Проектная работа курса OTUS «AI Agents»:
код, тесты, документы и деплой сделаны coding-агентом Claude Code в настроенной для него среде,
решения и проверку принимал автор.

- Прод: <https://otus-ai.silentharbor.ru/v2/> (вход — `/login/`, прежний вариант — `/`, прототип — `/prototype/`)
- Мониторинг: [страница UptimeRobot](https://stats.uptimerobot.com/UKCi9uP3gR)
- Учётку для проверки автор присылает отдельно: логинов и паролей в репозитории нет.

## Проектная работа: коротко

**Проблема.** Библиотекарь ведёт выдачи вручную: не видно, сколько экземпляров книги свободно, у кого
просрочка и кто уже взял предельное число книг. Подробно — [`docs/handoff/prd.md`](docs/handoff/prd.md).

**Решение.** Экран выдачи и возврата, где сервер сам проверяет правила и называет причину отказа:

- каталог книг с экземплярами и «Свободно: N из M», читатели, полный CRUD;
- выдача с лимитом 3 книги на читателя и сроком 14 дней, возврат, просрочка, продление;
- вход, роли библиотекаря и читателя, RLS в базе: читатель видит только свои выдачи;
- AI-черновик книги: кнопка «Заполнить из текста» отправляет строку в DeepSeek и заполняет форму;
- адаптивная вёрстка от 360 px, состояния «Загрузка…», пустого списка и ошибки рядом с действием.

| AI-черновик книги на проде                              | Выдача: срок и статус                            | Узкий экран 375 px                                |
| ------------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------- |
| ![AI-черновик](docs/screenshots/hw5-ai-live-draft.webp) | ![Выдача](docs/screenshots/hw5-loan-issued.webp) | ![375 px](docs/screenshots/hw4-public-v2-375.png) |

Презентация защиты, 5 слайдов с заметками докладчика: [`docs/presentation/library-project.pptx`](docs/presentation/library-project.pptx).

### Стек и архитектура

TypeScript strict везде. Клиент: React + Vite; вариант `/v2/` — Tailwind 4, shadcn/ui (radix-nova), Motion,
lucide-react на токенах [`DESIGN.md`](DESIGN.md). Сервер: Express 5, вход проверяется zod. Бизнес-правила —
чистые функции в `src/domain/` без I/O. База: PostgreSQL 17, миграции в [`db/migrations/`](db/migrations/).
Тесты: Vitest + supertest, тесты на настоящей базе, Playwright e2e. Деплой: Docker Compose и Caddy на VPS,
GitHub Actions.

```mermaid
flowchart LR
    U[Браузер] -->|HTTPS| C[Caddy на VPS]
    C --> W[web: nginx<br/>статика /, /v2/, /login/]
    W -->|/api| A[api: Express 5 + zod]
    A --> D[src/domain<br/>лимит, срок, доступность]
    A -->|роль library_api, RLS| P[(PostgreSQL 17<br/>books, readers, loans,<br/>users, sessions, ai_usage)]
    A -->|json_object, max_tokens 300| L[DeepSeek API]
    M[UptimeRobot] -.->|/api/health/ready| C
```

Таблицы связаны внешними ключами: `loans` ссылается на `books` и `readers`, `sessions` и `ai_usage` —
на `users`, читатель-пользователь — на `readers`. Схема и права — [`docs/api-spec.md`](docs/api-spec.md)
(21 маршрут) и [`docs/rls-verification.md`](docs/rls-verification.md).

**AI-фича и контроль стоимости.** `POST /api/ai/book-draft` просит у модели JSON (`response_format`
json_object), ответ проверяет zod, лишние поля отбрасываются. Расход ограничен: квота `AI_DAILY_LIMIT`
(по умолчанию 20 запросов на пользователя в сутки) в таблице `ai_usage` под RLS, `max_tokens` 300, таймаут
15 с, текст до 2000 символов. Ключ живёт только на сервере. Отказы — 429 `AI_LIMIT_REACHED`,
422 `AI_NOTHING_FOUND`, 502, 503 `AI_DISABLED`, 504. Код — [`src/server/ai/`](src/server/ai/).

### Как изменение попадает в main и на прод

```mermaid
flowchart LR
    B[Ветка feat/*<br/>агент пишет и тестирует] --> R[Ревью<br/>subagent reviewer]
    R --> PR[Pull Request]
    PR --> CI{GitHub Actions<br/>checks, db, e2e}
    CI -->|зелёный| MG[Merge делает автор]
    MG --> DP[deploy.yml<br/>SSH на VPS, compose up]
    DP --> HC[Проверка /api/health/ready]
```

Агент не пушит в `main`: это запрет в [`AGENTS.md`](AGENTS.md), deny `git push origin main` в
[`.claude/settings.json`](.claude/settings.json) и защита ветки с обязательными проверками, которая
действует и на администратора ([`docs/branch-protection.md`](docs/branch-protection.md)). Push и PR агент
делает только после «да» автора, merge — сам автор.

### Требования проекта → где смотреть

| Требование                                   | Где в репозитории                                                                                                                                                                                                                          |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Фронтенд: 3+ экрана, адаптив, состояния      | `/v2/`, `/login/`, `/`, `/prototype/`; [`src/client-v2/`](src/client-v2/), e2e [`tests/e2e/`](tests/e2e/); раздел «Модуль 4»                                                                                                               |
| БД: 3+ связанные таблицы, CRUD, auth, RLS    | [`db/migrations/`](db/migrations/), [`docs/api-spec.md`](docs/api-spec.md), [`tests/db/`](tests/db/) (в том числе отказы доступа); раздел «Модуль 5»                                                                                       |
| AI: structured output, контроль расхода      | [`src/server/ai/`](src/server/ai/), [`src/client-v2/api/live-client.ts`](src/client-v2/api/live-client.ts); снимки `docs/screenshots/hw5-ai-live-*`                                                                                        |
| Деплой онлайн, CI/CD с автодеплоем           | [`.github/workflows/ci.yml`](.github/workflows/ci.yml), [`deploy.yml`](.github/workflows/deploy.yml), [`docker-compose.yml`](docker-compose.yml); раздел «Модуль 6»                                                                        |
| CLAUDE.md, rules, memory, hooks              | [`CLAUDE.md`](CLAUDE.md), [`AGENTS.md`](AGENTS.md), [`.claude/rules/`](.claude/rules/), [`docs/memory.md`](docs/memory.md), [`.claude/hooks/`](.claude/hooks/); раздел «Модуль 2»                                                          |
| Handoff: PRD, истории, критерии, design      | [`docs/handoff/prd.md`](docs/handoff/prd.md), [`user-stories.md`](docs/handoff/user-stories.md), [`DESIGN.md`](DESIGN.md), [`docs/research/`](docs/research/); раздел «Модуль 3»                                                           |
| Цикл GSD                                     | [`.planning/ROADMAP.md`](.planning/ROADMAP.md), [`STATE.md`](.planning/STATE.md), `.planning/phases/*/` (CONTEXT, SPEC, VERIFICATION)                                                                                                      |
| TDD, пути ошибок, отказы доступа             | skill [`write-tests`](.claude/skills/write-tests/), [`docs/test-matrix.md`](docs/test-matrix.md), [`tests/db/access-matrix.test.ts`](tests/db/access-matrix.test.ts)                                                                       |
| Независимое AI-ревью и проверка безопасности | subagent [`reviewer`](.claude/agents/reviewer.md), skill [`review-step`](.claude/skills/review-step/), [`docs/security-audit.md`](docs/security-audit.md) (OWASP Top 10), ревью в PR #26                                                   |
| Мульти-агентная и фоновая задача             | субагенты [`backend`](.claude/agents/backend.md) и [`frontend`](.claude/agents/frontend.md) в worktree, [`docs/handoff/hw7-run-log.md`](docs/handoff/hw7-run-log.md); ночная задача [`docs/hw7-nightly-task.md`](docs/hw7-nightly-task.md) |
| Контроль: права, лимиты, секреты             | [`.claude/settings.json`](.claude/settings.json), hooks `protect-files` и `write-scope`, квота AI, [`docs/security-checklist.md`](docs/security-checklist.md)                                                                              |
| Метрики: время, токены                       | [`docs/hw7-measurement.md`](docs/hw7-measurement.md), [`docs/context-usage.md`](docs/context-usage.md)                                                                                                                                     |
| Evals AI-фичи и сессии `/goal`               | не выполнено осознанно, причина и замена — подраздел [«Осознанные исключения»](#осознанные-исключения)                                                                                                                                     |

### Агенты на каждом этапе

| Этап                      | Кто работал                                                                  | Артефакт                                                                        |
| ------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Исследование и требования | агент с веб-поиском, `/gsd-explore`, `/gsd-spec-phase`, `/gsd-discuss-phase` | `docs/research/`, `docs/handoff/`, `04-SPEC.md`, `*-CONTEXT.md`                 |
| Дизайн                    | агент по `DESIGN.md`, Playwright MCP для снимков                             | `DESIGN.md`, `docs/mockups/`, прототип `/prototype/`                            |
| План                      | `gsd-phase-researcher`, `gsd-planner`, `gsd-plan-checker`                    | планы фаз в `.planning/phases/`                                                 |
| Код                       | `gsd-executor`; в ДЗ-7 — `backend` и `frontend` параллельно в worktree       | ветки `feat/*`, коммиты по Conventional Commits                                 |
| Тесты                     | skill `write-tests` (сначала красный тест), Postgres MCP для проб RLS        | `tests/unit/`, `tests/db/`, `tests/e2e/`, `docs/rls-verification.md`            |
| Ревью и безопасность      | `reviewer` (только чтение), `gsd-code-reviewer`, `gsd-security-auditor`      | `01-REVIEW.md`, `docs/handoff/hw7-review-*.md`, `docs/security-audit.md`        |
| Проверка                  | `gsd-verifier`, агентный e2e на проде во встроенном браузере                 | `*-VERIFICATION.md`, [`docs/agent-e2e-protocol.md`](docs/agent-e2e-protocol.md) |
| Эксплуатация              | ночная задача по cron, разбор логов агентом                                  | `docs/hw7-nightly-sample.md`, [`docs/log-analysis.md`](docs/log-analysis.md)    |

### Проблема → решение

1. **Гонка за последний экземпляр.** Две одновременные выдачи могли пройти обе и нарушить лимит. Решение:
   выдача блокирует книгу и читателя (`for update`), тест запускает две транзакции и ждёт обе через
   `pg_stat_activity`, без пауз ([`tests/db/`](tests/db/)).
2. **Агент мог прочитать секреты в обход правил.** Ревью фазы 1 нашло обходы hook `protect-files` через
   подстановки, `sh -c` и обёртки команд. Решение: каждый найденный обход стал тестом, неясные конструкции
   с секретом в тексте запрещаются целиком; hook — эвристика, это записано в
   [`docs/security-checklist.md`](docs/security-checklist.md).
3. **Прокси Vite ломал проверку Origin.** Короткая запись proxy включает `changeOrigin: true`, и сервер
   отклонял запросы со своего же сайта. Нашли e2e, в `vite.config.ts` задано `changeOrigin: false`.

### Метрики

| Что                                            | Значение                                                                  |
| ---------------------------------------------- | ------------------------------------------------------------------------- |
| Одна фича (продление) командой и одним агентом | команда 24 мин 53 с и 13,8 млн токенов; один агент 76 мин 32 с и 11,2 млн |
| Раунды ревью до чистого результата             | команда — 1, один агент — 3                                               |
| Тесты                                          | около 800 unit и API, 121 на базе, 94 e2e                                 |
| Покрытие строк                                 | unit 69 %, тесты базы 72 % ([`docs/test-matrix.md`](docs/test-matrix.md)) |
| История                                        | 33 слитых PR, каждое изменение через PR и CI                              |
| AI-ревью PR #26                                | 0 Critical, 2 Warning, 10 Info                                            |

Замер команды — одно наблюдение, не статистика: [`docs/hw7-measurement.md`](docs/hw7-measurement.md).

### Осознанные исключения

Два пункта требований проекта не выполнены. Это решение автора: проект сдаётся вскоре после окончания курса,
и времени на подготовку было мало. Оно ушло на то, что проверяется на проде: правила, тесты, CI и деплой.

| Требование             | Что вместо него                                                                                                                                       | Как закрыть                                                                                 |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Evals для AI-черновика | ответ модели проверяет zod, тесты с подменённой моделью ([`tests/db/ai-book-draft.test.ts`](tests/db/ai-book-draft.test.ts)), живая проверка на проде | набор строк с ожидаемыми полями книги, прогон через DeepSeek, доля верных полей как метрика |
| Сессии `/goal`         | длинную работу вёл план GSD: `.planning/STATE.md`, планы фаз и `*-VERIFICATION.md` с проверкой каждого шага                                           | следующую длинную задачу вести через `/goal` и сравнить с GSD                               |

### Резюме автора

- **Чему научился.** Агенту нужен не длинный промпт, а среда: правила в `AGENTS.md`, hooks там, где ошибка
  дорогая, план GSD с проверкой каждого шага командой. Решения и merge остаются за человеком.
- **Что стало быстрее.** Типовую фичу на бэкенде и фронтенде команда агентов в worktree сделала за 25 минут
  против 77 у одного агента. Ревью, тесты на пути отказа и снимки экрана агент делает сам.
- **Как выросло качество.** Качество держат механизмы, а не внимание: TDD, тесты отказов доступа, RLS,
  обязательный CI, ревью отдельным агентом, ночная проверка прода.
- **Что не сделано.** Evals и сессии `/goal` — осознанные исключения, причина выше.

## Запуск

Нужны Node.js 24 и Docker: Postgres 17 работает в контейнере. Пароли лежат в локальном файле окружения,
он в git не входит; имена переменных — в разделе «Модуль 5 → Запуск локально».

```bash
npm ci
npm run db:up            # Postgres на 127.0.0.1:5432
npm run db:migrate       # миграции в dev-базу
npm run db:create-user -- --login LOGIN --role librarian   # пароль читается со stdin
npm run dev              # API на :3000, UI на http://localhost:5173/v2/ (вход: /login/)
```

| Задача           | Команда                                                                |
| ---------------- | ---------------------------------------------------------------------- |
| Unit и API тесты | `npm test`                                                             |
| Тесты базы       | `npm run test:db` (нужен `npm run db:up`)                              |
| E2E              | `npm run test:e2e` (сам поднимает `npm run dev`)                       |
| Полная проверка  | `npm run check` (типы, линтер, форматирование, unit-тесты, тесты базы) |

## Как агент работает в проекте

Режим по умолчанию — `acceptEdits`: правки видны в git и проверяются hooks, а рискованные команды
остаются под allow / ask / deny.

**Контекст.** При старте сессии агент читает `CLAUDE.md`, а через него `AGENTS.md` (правила
для любого агента) и `.planning/STATE.md` (текущая позиция и прогресс; план вехи — в
`.planning/ROADMAP.md`). Журнал `docs/memory.md` хранит, что сделано, какие решения приняты,
что дальше и где были ловушки. По нему новая сессия продолжает работу с того места, где
остановилась прошлая.

**Цикл шага.**

1. Агент предлагает шаг: зачем он нужен и что будет сделано. Работа начинается только после
   подтверждения.
2. Ветка `feat/<кратко>` или `fix/<кратко>`, в `main` — только через Pull Request.
3. Бизнес-правила и API — по TDD. Skill `write-tests` агент вызывает сам: сначала падающий
   тест, потом код. Для `src/domain/` и `tests/e2e/` подгружаются свои rules из `.claude/rules/`.
4. После каждой правки hook `format-and-lint` запускает Prettier и ESLint. Ошибки сразу
   возвращаются агенту.
5. UI агент проверяет сам в браузере через Playwright MCP (`.mcp.json`).
6. Шаг готов, когда `npm run check` зелёный, а для UI — ещё и `npm run test:e2e`. Прогресс
   ведут команды GSD в `.planning/ROADMAP.md` и `.planning/STATE.md`, итог записывается в
   `docs/memory.md`.
7. Ревью перед PR запускает человек командой `/review-step`. Его делает read-only subagent
   `reviewer`, замечания исправляются в той же ветке.
8. Push и PR — только с подтверждения человека, merge делает человек.

**Права и ограничения агента.** Мягкие правила (`AGENTS.md`, rules) дублируются жёсткими там,
где ошибка дорого стоит. Права заданы в `.claude/settings.json`:

- allow (без вопросов): `npm run check`, `npm test`, `npm run lint`, `npm run typecheck`,
  `npm run format`, `npx vitest run`, e2e, read-only git (`status`, `diff`, `log`, `show`,
  просмотр веток `git branch` без удаления и переименования), `git add`, `git commit`;
- ask (подтверждает человек): `git push`, `gh pr create`, `gh pr merge`, `npm install`;
- deny: чтение и правка `.env*`, правка `package-lock.json`, `rm -rf`, `git push --force`,
  `git push origin main`, `npm publish`;
- hook `protect-files` блокирует запись в `.env*`, `.git/` и `package-lock.json`, в том числе
  через Bash;
- hook `reviewer-readonly` не даёт ревьюеру менять файлы.

Эти проверки сверяют шаблоны команд, это не песочница. Hooks работают только после `npm ci`:
без него они не запускаются, и защита молча пропадает. Что они ловят и как их можно обойти —
в разделе «Ограничения» [`docs/about.md`](docs/about.md#ограничения).

**Как запустить тесты.**

```bash
npm test                                                     # все unit и API тесты
npx vitest run tests/unit/loans.test.ts -t "<имя теста>"     # один тест
npm run test:e2e                                             # e2e, сам поднимает npm run dev
npm run check                                                # типы, линтер, форматирование, unit, test:db
```

Если npm ходит через локальный HTTP-прокси, e2e падает по таймауту `webServer`. Тогда запускать
так: `env -u http_proxy -u https_proxy -u HTTP_PROXY -u HTTPS_PROXY npm run test:e2e`.

## Модуль 2: агентно-ориентированный пайплайн

Задание — [`docs/homework-2.md`](docs/homework-2.md). Вся работа сделана в ветке `feat/module-2`
как веха GSD из пяти фаз: план и прогресс — [`.planning/ROADMAP.md`](.planning/ROADMAP.md), требования
с отметками — [`.planning/REQUIREMENTS.md`](.planning/REQUIREMENTS.md). Архитектура среды агента по
слоям (инструкции, планирование, память, hooks, контекст) — [`docs/architecture.md`](docs/architecture.md).
Ход работы по шагам, с решениями и ловушками — [`docs/memory.md`](docs/memory.md).

Цикл разработки с агентом целиком показывает [фаза 1](.planning/phases/01-bazovaya-liniya-edinyy-plan-i-gigiena-bezopasnosti/):
обсуждение (`01-CONTEXT.md`, `01-DISCUSSION-LOG.md`) → 9 планов `01-0N-PLAN.md` с отчётами `01-0N-SUMMARY.md` →
ревью кода (`01-REVIEW.md`) и проверка цели фазы (`01-VERIFICATION.md`) → планы закрытия найденных пробелов
(01-06…01-09) и повторная проверка. Фазы 2–5 — настройка среды, Discovery и документация, они выполнены
без отдельных планов GSD (в ROADMAP — «без планов»).

Команды вида `/…` вводятся в сессии Claude Code, остальные — в терминале из корня проекта.

| Пункт ДЗ                                   | Артефакты                                                                                                                                                                                                                                                                                                                     | Команда проверки                                                                                                                                                                             | Скриншоты                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. gsd-core, проект инициирован            | [`ROADMAP.md`](.planning/ROADMAP.md), [`STATE.md`](.planning/STATE.md), [`REQUIREMENTS.md`](.planning/REQUIREMENTS.md), [`architecture.md`](docs/architecture.md), [`security-checklist.md`](docs/security-checklist.md); полный цикл GSD — [фаза 1](.planning/phases/01-bazovaya-liniya-edinyy-plan-i-gigiena-bezopasnosti/) | `/gsd-progress`; `npx vitest run tests/unit/protect-files.test.ts tests/unit/secret-names.test.ts tests/unit/reviewer-readonly.test.ts tests/unit/shell.test.ts` (439 тестов обходов `.env`) | [`/gsd-progress`](docs/screenshots/hw2-plan01-progress.png)                                                                                                                                                                                                                                                                                                                                                                                                      |
| 2. Память агента                           | claude-mem 15.0.1 (вне git, установка — ниже); запасной вариант — [`docs/memory.md`](docs/memory.md) + дайджест [`session-start.ts`](.claude/hooks/session-start.ts)                                                                                                                                                          | `npx -y claude-mem@15.0.1 doctor`; в новой сессии: «Какое кодовое имя у следующей фичи?» — факта нет в репозитории                                                                           | [сессия A](docs/screenshots/hw2-mem03-session-a.png), [сессия B](docs/screenshots/hw2-mem03-session-b.png); без claude-mem — [плагины выключены](docs/screenshots/hw2-mem04-plugins-off.png), [ответ по дайджесту](docs/screenshots/hw2-mem04-digest-answer.png)                                                                                                                                                                                                 |
| 3. Быстрые команды и auto hooks            | [`.claude/skills/lib-*`](.claude/skills/), hooks [`session-start.ts`](.claude/hooks/session-start.ts), [`pre-compact.ts`](.claude/hooks/pre-compact.ts), регистрация — [`.claude/settings.json`](.claude/settings.json)                                                                                                       | `/lib-status`, `/lib-check`, `/hooks`; `npx vitest run tests/unit/session-start.test.ts tests/unit/pre-compact.test.ts tests/unit/lib-skills.test.ts tests/unit/format-and-lint.test.ts`     | [`/lib-status`](docs/screenshots/hw2-hook01-status.png), [`/lib-check`](docs/screenshots/hw2-hook01-check.png), [`/lib-handoff`](docs/screenshots/hw2-hook01-handoff.png), [`/lib-commit`](docs/screenshots/hw2-hook01-commit.png), [`/hooks`](docs/screenshots/hw2-hook02-hooks-menu.png), [дайджест](docs/screenshots/hw2-hook02-session-answer.png), [чек-пойнт](docs/screenshots/hw2-hook03-compact.png)                                                     |
| 4. Управление контекстом, usage до и после | `autoCompactWindow: 200000` в [`.claude/settings.json`](.claude/settings.json), чек-пойнт `PreCompact` → `SessionStart(compact)`, statusline и монитор GSD, политика — раздел «Контекст» в [`AGENTS.md`](AGENTS.md), замеры — [`docs/context-usage.md`](docs/context-usage.md)                                                | `/context` (строка «Auto-compact window: 200k tokens»); `npx vitest run tests/unit/settings-permissions.test.ts -t "auto-compact window"`                                                    | usage [до](docs/screenshots/hw2-usage-before.png) / [после](docs/screenshots/hw2-usage-after.png); `/context` [до](docs/screenshots/hw2-context-before-progress.png) / [после](docs/screenshots/hw2-context-after-progress.png); [сжатие вручную](docs/screenshots/hw2-ctx02-manual.png), [автосжатие](docs/screenshots/hw2-ctx02-auto.png), [statusline](docs/screenshots/hw2-ctx03-statusline.png), [WARNING монитора](docs/screenshots/hw2-ctx03-warning.png) |
| 5. Discovery в GSD                         | [`renewal-and-fines.md`](.planning/notes/renewal-and-fines.md) (`/gsd-explore`), [`04-SPEC.md`](.planning/phases/04-discovery-prodlenie-i-peni/04-SPEC.md), [`04-CONTEXT.md`](.planning/phases/04-discovery-prodlenie-i-peni/04-CONTEXT.md)                                                                                   | `git diff --stat ca429d0 -- src tests` — пусто: Discovery код не менял                                                                                                                       | [пустой diff и артефакты](docs/screenshots/hw2-disc01-diff.png)                                                                                                                                                                                                                                                                                                                                                                                                  |

**Как читать скриншоты usage.** `/usage` показывает расход лимитов подписки, накопленный к моменту
снимка (сессия 55% → 22%, неделя 19% → 48%), а не цену сценария, поэтому «до» и «после» напрямую не
сравниваются. Эффект управления контекстом виден на снимках `/context` одного сценария: старт
36.8k → 37.4k, после `/gsd-progress` — 9% окна 1M → 47% окна 200k, то есть порог автосжатия теперь
достижим и отслеживается statusline. Сценарий и разбор — в [`docs/context-usage.md`](docs/context-usage.md).

### Итог Discovery «продление и пени»

Пройдено `/gsd-explore` → `/gsd-spec-phase` (неоднозначность 0.17 при пороге 0.20) → `/gsd-discuss-phase`.
Открытые вопросы — в разделе SPEC, решения D-01…D-10 — в CONTEXT.

**Решили:**

- Продление: +14 дней от текущего срока, не больше 2 раз. Просроченную выдачу и выдачу должника не продлить.
- Пеня: 10 ₽ за каждые начатые сутки просрочки, не больше 300 ₽ на выдачу. Считается в целых копейках.
- Читатель с неоплаченной пеней не может взять новую книгу. Пеню можно отметить оплаченной только целиком
  и только после возврата книги.
- Ставка, потолок и лимит продлений хранятся в `LoanPolicy`. Правила пеней — в `src/domain/fines.ts`.
- Формат хранилища v1→v2 мигрирует при чтении файла. Повреждённый файл отклоняется целиком. Выдачи из v1
  освобождены от пени (`fineExempt`), задним числом ничего не начисляется.

**Отложили:**

- Реализацию (домен, API, UI, миграция) — на следующую веху (LOAN-01).
- Очередь и бронь, уведомления, кассу и частичную оплату, прощение пени, роли.
- Резервную копию файла перед миграцией и перенос миграций на SQLite.

## Модуль 3: продуктовая аналитика и визуальная концепция

Задание — [`docs/homework-3.md`](docs/homework-3.md). Работа сделана в ветке `feat/design-md`. Результат — материалы
для изменения интерфейса и план его выполнения. **Код в этом ДЗ не менялся:** `src/client` остался прежним,
`/gsd-execute-phase` не запускался. Входная точка для агента — [`docs/handoff/context.md`](docs/handoff/context.md).

Команды вида `/…` вводятся в сессии Claude Code, остальные — в терминале из корня проекта.

| Пункт ДЗ                                  | Артефакты                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Команда проверки                                                               | Скриншоты                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1. Аналоги: фичи, UX, UI                  | [`competitors.md`](docs/research/competitors.md): Libib, Koha, Evergreen, что берём и что нет                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | —                                                                              | —                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 2. Полный контекст для агента             | [`context.md`](docs/handoff/context.md), [`prd.md`](docs/handoff/prd.md), [`prd-review.md`](docs/handoff/prd-review.md) (критика PRD и реализуемость), [`user-stories.md`](docs/handoff/user-stories.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | —                                                                              | интерфейс до изменений: [основной](docs/screenshots/hw3-before-main.png), [отказ](docs/screenshots/hw3-before-error-limit.png), [сбой API](docs/screenshots/hw3-before-api-down.png), [пусто](docs/screenshots/hw3-before-empty.png), [телефон](docs/screenshots/hw3-before-mobile.png)                                                                                                                                                                                                    |
| 3. `gsd-discuss-phase` и `gsd-plan-phase` | [`06-CONTEXT.md`](.planning/phases/06-produktovaya-analitika-i-vizualnaya-kontseptsiya/06-CONTEXT.md), [`06-DISCUSSION-LOG.md`](.planning/phases/06-produktovaya-analitika-i-vizualnaya-kontseptsiya/06-DISCUSSION-LOG.md), [`06-PATTERNS.md`](.planning/phases/06-produktovaya-analitika-i-vizualnaya-kontseptsiya/06-PATTERNS.md), планы [`06-01`](.planning/phases/06-produktovaya-analitika-i-vizualnaya-kontseptsiya/06-01-PLAN.md), [`06-02`](.planning/phases/06-produktovaya-analitika-i-vizualnaya-kontseptsiya/06-02-PLAN.md), [`06-03`](.planning/phases/06-produktovaya-analitika-i-vizualnaya-kontseptsiya/06-03-PLAN.md), [`06-04`](.planning/phases/06-produktovaya-analitika-i-vizualnaya-kontseptsiya/06-04-PLAN.md) | `git diff --stat main -- src tests package.json package-lock.json` — пусто     | discuss-phase: [часть 1](docs/screenshots/hw3-discuss-phase-1.png), [часть 2](docs/screenshots/hw3-discuss-phase-2.png)                                                                                                                                                                                                                                                                                                                                                                    |
| 4. UX-паттерны: экраны, переходы          | [`ux-patterns.md`](docs/handoff/ux-patterns.md), макет [`main-screen.html`](docs/mockups/main-screen.html)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | открыть макет в браузере; состояния переключаются адресом, например `#refusal` | макет: [рабочий вид](docs/screenshots/hw3-mockup-work.png), [первый запуск](docs/screenshots/hw3-mockup-first.png), [ожидание](docs/screenshots/hw3-mockup-waiting.png), [выдано](docs/screenshots/hw3-mockup-issued.png), [возврат](docs/screenshots/hw3-mockup-returned.png), [сохранено](docs/screenshots/hw3-mockup-saved.png), [отказ](docs/screenshots/hw3-mockup-refusal.png), [сбой](docs/screenshots/hw3-mockup-failed.png), [390 px](docs/screenshots/hw3-mockup-narrow-390.png) |
| 5. Цвета для UI                           | [`DESIGN.md`](DESIGN.md): роли цветов, контраст, типографика, отступы, компоненты, состояния                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | —                                                                              | те же снимки макета                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |

**Что изменилось после обсуждения.** На снимках discuss-phase выбрано настроение «Тёплый библиотечный». Позже автор
заменил палитру на [свою из Coolors](https://coolors.co/a8d5e2-f9a620-ffd449-548c2f-104911), поэтому действующее решение —
D-06 в `06-CONTEXT.md` и `DESIGN.md`. Контраст пересчитан под новую палитру.

**Что не подтверждено:**

- Спрос на продукт: пользователей и интервью нет.
- Текущий вид Libib, Koha и Evergreen: UI оценён по снимкам из документации, живые экраны не открывались.
- Дубль при двойном клике (FR-3): риск виден по коду, но не воспроизведён. Падающий тест стоит в задаче 3 плана `06-01`:
  если он не упадёт, выполнение останавливается.
- Сами планы не выполнялись, снимков «после» нет: вместо них показан статичный макет. После ручных правок
  по итогам второй проверки планы прошли только автоматические проверки структуры и покрытия решений.

## Модуль 4: быстрое прототипирование и MVP

Задание — [`docs/homework-4.md`](docs/homework-4.md). Работа сделана в ветке `feat/mvp-prototype` как
[фаза 7](.planning/phases/07-bystroe-prototipirovanie-i-sborka-mvp/): решения D-01…D-16 — в
[`07-CONTEXT.md`](.planning/phases/07-bystroe-prototipirovanie-i-sborka-mvp/07-CONTEXT.md), 10 планов с отчётами
`07-NN-SUMMARY.md`. Домен, API и формат `data/library.json` не менялись. Рядом работают три варианта интерфейса,
между ними переключают ссылки в подвале:

- `/` — прежний интерфейс, «до»; заморожен, добавлены только ссылки на варианты (D-01, D-03);
- `/prototype/` — кликабельный прототип на демо-данных в памяти браузера, без сервера, восемь состояний макета (D-10);
- `/v2/` — MVP на тех же компонентах и настоящем API (D-11).

Запуск: `npm run dev`, затем `http://localhost:5173/v2/` и `http://localhost:5173/prototype/`. В Docker:
`docker compose up --build -d`, затем `http://localhost:8080` (nginx отдаёт статику и проксирует `/api` в Node,
данные на томе, пустой том получает [`data/seed.json`](data/seed.json), D-14).

Публичные ссылки (собственный VPS у [Play2Go](https://play2go.cloud/), HTTPS):

- MVP: https://otus-ai.silentharbor.ru/v2/
- Прототип: https://otus-ai.silentharbor.ru/prototype/
- Прежний интерфейс: https://otus-ai.silentharbor.ru/

| Пункт ДЗ    | Артефакты                                                                                                                                                                                                                                              | Команда проверки                                                                                                                                                                                                                                                                     | Скриншоты                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Ссылка                                                      |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| 1. UX, UI   | [`DESIGN.md`](DESIGN.md): разделы «Соответствие токенам shadcn/ui», «Форма и глубина» (исключение про анимации, D-07), «История изменений»; [`ux-patterns.md`](docs/handoff/ux-patterns.md), макет [`main-screen.html`](docs/mockups/main-screen.html) | `npx vitest run tests/unit/css-tokens.test.ts` — цвета и отступы `/v2/` и `/prototype/` только из токенов `DESIGN.md`                                                                                                                                                                | [рабочий вид `/v2/`](docs/screenshots/hw4-v2-work.png), [375 px](docs/screenshots/hw4-v2-narrow-375.png)                                                                                                                                                                                                                                                                                                                                                       | —                                                           |
| 2. Прототип | [`src/client-v2/prototype/`](src/client-v2/prototype/) (сценарии по хешу адреса), [`src/client-v2/demo/`](src/client-v2/demo/) (адаптер API в памяти, вызывает функции `src/domain`)                                                                   | `npx playwright test tests/e2e/prototype.spec.ts`                                                                                                                                                                                                                                    | [работа](docs/screenshots/hw4-prototype-work.png), [первый запуск](docs/screenshots/hw4-prototype-first.png), [сбой](docs/screenshots/hw4-prototype-failed.png), [ожидание](docs/screenshots/hw4-prototype-waiting.png), [сохранено без списка](docs/screenshots/hw4-prototype-saved.png), [выдано](docs/screenshots/hw4-prototype-issued.png), [отказ](docs/screenshots/hw4-prototype-refusal.png), [возвращено](docs/screenshots/hw4-prototype-returned.png) | [прототип](https://otus-ai.silentharbor.ru/prototype/)      |
| 3. MVP      | [`src/client-v2/`](src/client-v2/): `App.tsx`, `features/`, компоненты shadcn в `components/ui/`; библиотеки — ниже                                                                                                                                    | `npx playwright test tests/e2e/v2-shell.spec.ts tests/e2e/v2-outcome.spec.ts tests/e2e/v2-lock.spec.ts tests/e2e/v2-lists.spec.ts tests/e2e/v2-hints.spec.ts tests/e2e/v2-layout.spec.ts tests/e2e/v2-motion.spec.ts tests/e2e/v2-main-flow.spec.ts tests/e2e/variant-links.spec.ts` | [рабочий вид](docs/screenshots/hw4-v2-work.png), [выдано](docs/screenshots/hw4-v2-issued.png), [отказ](docs/screenshots/hw4-v2-refusal.png), [375 px](docs/screenshots/hw4-v2-narrow-375.png), [ссылки на `/`](docs/screenshots/hw4-old-links.png)                                                                                                                                                                                                             | [MVP](https://otus-ai.silentharbor.ru/v2/)                  |
| 4. Хостинг  | [`Dockerfile`](Dockerfile), [`docker-compose.yml`](docker-compose.yml), [`docker/nginx.conf`](docker/nginx.conf), [`data/seed.json`](data/seed.json); собственный VPS с Docker Compose и Caddy (HTTPS, `reverse_proxy` на `127.0.0.1:8080`)            | `E2E_BASE_URL=https://otus-ai.silentharbor.ru E2E_REAL_FONT=1 npx playwright test -c playwright.docker.config.ts tests/e2e/release-checklist.spec.ts` — чек-лист перед показом (D-13), 5 passed                                                                                      | [`/v2/` на 375 px](docs/screenshots/hw4-public-v2-375.png), [`/prototype/`](docs/screenshots/hw4-public-prototype.png)                                                                                                                                                                                                                                                                                                                                         | [otus-ai.silentharbor.ru](https://otus-ai.silentharbor.ru/) |

Чек-лист перед показом (D-13) — [`release-checklist.spec.ts`](tests/e2e/release-checklist.spec.ts): каждый тест в новом
контексте браузера (аналог окна инкогнито), заголовок вкладки, консоль без ошибок, ни одного ответа с кодом 400 и выше,
375 px без горизонтальной прокрутки на `/v2/` и `/prototype/`. С `E2E_REAL_FONT=1` настоящий шрифт IBM Plex Sans
грузится из Google Fonts и тоже проверяется. На публичном адресе 2026-11-16: 5 passed. Адреса без косой черты
(`/v2`, `/prototype`) отвечают 301 на адрес с косой чертой, `http://` — 308 на `https://`.

### Библиотеки с урока

Взяты:

- **Tailwind CSS 4** (4.3.5, плагин `@tailwindcss/vite`): все стили `/v2/` и `/prototype/`, токены `DESIGN.md` в
  `@theme` файла [`src/client-v2/styles.css`](src/client-v2/styles.css).
- **shadcn/ui** (пресет `radix-nova` на Radix): компоненты `button`, `input`, `label`, `card`, `table`, `alert`,
  `native-select` в `src/client-v2/components/ui/`, переписаны без теней и цветов вне токенов. Список выбора —
  нативный `<select>`; для подтверждений своя обёртка с `role="status"` (D-12).
- **lucide-react**: единственный набор иконок (стрелка списка выбора в `native-select`).
- **Motion** (14.14.0): вход сообщения, новой строки выдачи и таблицы после пустого текста, 150–300 мс, при
  `prefers-reduced-motion` без движения (D-07).
- **21st.dev**: только просмотрены образцы Table, Empty State и Alert (`DESIGN.md`, «Откуда взято»); код не взят —
  компоненты сделаны на shadcn/ui.

Не взяты (D-06):

- **TailArk** — набор секций лендинга, а лендинг не делаем.
- **GSAP** — анимации закрывает Motion (D-05, D-07), второй движок анимаций не нужен.
- **Design OS** — видение, сущности, токены и экраны уже есть после ДЗ-3 (`docs/handoff/`, `DESIGN.md`, макет).
- **UI/UX Pro Max** — направление, палитра и шрифт уже выбраны автором в ДЗ-3.

### Принятый риск

- **Собственный VPS вместо Vercel или TimeWeb Cloud.** Пункт 4 называет эти площадки; приложение размещено на собственном
  VPS у провайдера [Play2Go](https://play2go.cloud/) (Ubuntu, Docker Compose, Caddy с HTTPS). Причина: MVP пишет данные в файл на томе (D-14), ему нужен сервер с
  постоянным диском, а статический хостинг для `/v2/` не подходит; выбор площадки оставлен автору (D-15). TimeWeb
  Cloud подошёл бы так же (тот же Docker Compose на облачном сервере), но у автора уже были VPS и домен; переезд —
  те же `git clone` и `docker compose up --build -d` на другом сервере, код не меняется. Один домен
  для трёх страниц — ссылки между вариантами работают без `VITE_APP_ORIGIN`. Порт `web` опубликован только на
  `127.0.0.1` хоста: Docker обходит ufw, снаружи открыт только HTTPS через Caddy.
- **Запись без входа.** Публичное демо принимает изменения от любого посетителя (ASVS V4 вне учебного объёма). Данные
  только демо (`Демо-…`, `@example.test`); сброс — `docker compose down -v` и запуск: пустой том снова получает seed. С ДЗ-5 запись возможна только после входа, а `docker compose down -v` удаляет и базу Postgres — на VPS не выполнять.

### Что не подтверждено

- Настоящие телефоны: ширина 375 px проверена только эмуляцией в Chromium.
- Другие браузеры: e2e и чек-лист идут только в Chromium.
- Vercel и TimeWeb Cloud: не использовались, сборка на них не проверялась.
- Сброс тома на сервере (`docker compose down -v`): выполнялся ли он на VPS, автор не сообщал.

## Модуль 5: бэкенд на PostgreSQL с AI-агентом

Задание — [`docs/homework-5.md`](docs/homework-5.md). Работа сделана в ветке `feat/hw5-backend` как
[фаза 8](.planning/phases/08-bekend-na-postgresql-s-ai-agentom/): решения D-01…D-17 — в
[`08-CONTEXT.md`](.planning/phases/08-bekend-na-postgresql-s-ai-agentom/08-CONTEXT.md), 14 планов с отчётами
`08-NN-SUMMARY.md`. Хранилище переехало с JSON-файла на PostgreSQL 17 в Docker, добавлены вход, две роли
(библиотекарь и читатель), RLS в базе, полный CRUD и AI-подсказка для формы книги. Режим `STORAGE=json` сохранён
для прежних тестов.

Репозиторий: https://github.com/Termogaz/otus-agents-library

Публичная версия: https://otus-ai.silentharbor.ru/ (`/`, `/v2/`, `/login/`, `/prototype/`) работает на Postgres со входом;
без входа `/api/books` отвечает 401.

| Пункт ДЗ        | Артефакты                                                                                                                                                                                                                                                                                                                                                                                     | Команда проверки                                                                                                                                                                                            | Скриншоты                                                                                                                                                                                                                                                                                                                                                             | Ссылка |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| 1. Схема данных | [`docs/architecture.md`](docs/architecture.md), раздел «Схема данных»: диаграмма, таблицы, роли БД, блокировки; [`db/migrations/001-schema.sql`](db/migrations/001-schema.sql)                                                                                                                                                                                                                | `npx vitest run tests/unit/schema-doc.test.ts` — миграции сверены с разделом документа                                                                                                                      | —                                                                                                                                                                                                                                                                                                                                                                     | —      |
| 2. БД и MCP     | [`docker-compose.yml`](docker-compose.yml) (сервис `postgres`, PG17), [`.mcp.json`](.mcp.json) (Postgres MCP Pro), протокол вызовов в [`docs/rls-verification.md`](docs/rls-verification.md), раздел «Подключение»                                                                                                                                                                            | `npm run db:up`, затем `npm run test:db` — миграции и подключение                                                                                                                                           | —                                                                                                                                                                                                                                                                                                                                                                     | —      |
| 3. Auth и RLS   | [`db/migrations/002-auth.sql`](db/migrations/002-auth.sql), [`003-rls.sql`](db/migrations/003-rls.sql), [`src/server/auth/`](src/server/auth/); 12 проб через MCP — [`docs/rls-verification.md`](docs/rls-verification.md), раздел «Пробы RLS через MCP»; негативные тесты [`tests/db/rls.test.ts`](tests/db/rls.test.ts), [`tests/db/access-matrix.test.ts`](tests/db/access-matrix.test.ts) | `npx vitest run --config vitest.db.config.ts tests/db/rls.test.ts tests/db/access-matrix.test.ts` (нужен `npm run db:up`)                                                                                   | [вход, отказ](docs/screenshots/hw5-login.png), [вид читателя](docs/screenshots/hw5-reader.png)                                                                                                                                                                                                                                                                        | —      |
| 4. API по спеке | [`docs/api-spec.md`](docs/api-spec.md) (19 маршрутов, коды отказов), CRUD книг, читателей и выдач в [`src/server/app.ts`](src/server/app.ts), каталог — [`src/domain/catalog.ts`](src/domain/catalog.ts); сценарий «выдача и возврат» с блокировками строк при гонке                                                                                                                          | `npx vitest run --config vitest.db.config.ts tests/db/api-crud.test.ts tests/db/api-loans.test.ts` — в том числе `issues the last copy once when two checkouts race`                                        | выдача и возврат на публичном сайте: [до](docs/screenshots/hw5-loan-before.webp), [выдано](docs/screenshots/hw5-loan-issued.webp), [возвращено](docs/screenshots/hw5-loan-returned.webp)                                                                                                                                                                              | —      |
| 5. Фронт и CORS | [`/login/`](src/client-v2/), [`/v2/`](src/client-v2/) на живом API, [`src/server/cors.ts`](src/server/cors.ts), [`src/server/origin-check.ts`](src/server/origin-check.ts); тексты ошибок — колонка «Текст в UI» в `docs/api-spec.md`                                                                                                                                                         | `npx playwright test tests/e2e/login.spec.ts tests/e2e/v2-session.spec.ts tests/e2e/v2-reader.spec.ts tests/e2e/v2-errors.spec.ts tests/e2e/v2-main-flow.spec.ts`; `npx vitest run tests/unit/cors.test.ts` | [вход](docs/screenshots/hw5-login.png), [вид читателя](docs/screenshots/hw5-reader.png)                                                                                                                                                                                                                                                                               | —      |
| Опционально: AI | [`src/server/ai/book-draft.ts`](src/server/ai/book-draft.ts), [`db/migrations/004-ai-usage.sql`](db/migrations/004-ai-usage.sql), кнопка «Заполнить из текста» на `/v2/`; покрытие — [`COVERAGE.md`](.planning/phases/08-bekend-na-postgresql-s-ai-agentom/COVERAGE.md)                                                                                                                       | `npx vitest run tests/unit/ai-book-draft.test.ts`, `npx vitest run --config vitest.db.config.ts tests/db/ai-book-draft.test.ts`, `npx playwright test tests/e2e/v2-ai-draft.spec.ts`                        | живой DeepSeek на публичном сайте: [пустая форма](docs/screenshots/hw5-ai-live-empty.webp), [черновик](docs/screenshots/hw5-ai-live-draft.webp), [книга сохранена](docs/screenshots/hw5-ai-live-saved.webp), [частичный черновик](docs/screenshots/hw5-ai-live-partial.png); [черновик AI](docs/screenshots/hw5-ai-draft.png) (ответ модели подменён, не живой вызов) | —      |

Снимки `hw5-login.png`, `hw5-reader.png` и `hw5-ai-draft.png` сделаны тестом [`tests/e2e/hw5-screenshots.spec.ts`](tests/e2e/hw5-screenshots.spec.ts) на тестовой базе:
в кадрах только записи «Демо-…» и фикстурные учётки тестовой базы.

Снимки `hw5-*.webp` и `hw5-ai-live-partial.png` сделал автор 2026-11-22 на публичном адресе https://otus-ai.silentharbor.ru/v2/ под библиотекарём,
с живым вызовом DeepSeek. В кадрах — читатель Reader1, заведённый автором на сайте, и демо-читатели; логинов и паролей нет.

- AI: [пустая форма](docs/screenshots/hw5-ai-live-empty.webp) → [черновик от DeepSeek](docs/screenshots/hw5-ai-live-draft.webp)
  (название, автор и ISBN из одной строки текста, итог «Черновик готов») → [книга сохранена](docs/screenshots/hw5-ai-live-saved.webp)
  кнопкой «Добавить», в каталоге «1 из 1».
- AI, частичный черновик: [текст без названия](docs/screenshots/hw5-ai-live-partial.png) «Лю Цысинь 978-0-7653-7706-7» —
  заполнены автор и ISBN, название пустое, итог «Черновик готов. Не распознаны: название — заполните вручную»
  (после выкладки `716da08`).
- Выдача и возврат: [до](docs/screenshots/hw5-loan-before.webp) («Свободно: 1 из 1», «На руках: 0») →
  [выдано](docs/screenshots/hw5-loan-issued.webp) (срок 06.12.2026, статус «На руках», кнопка «Вернуть») →
  [возвращено](docs/screenshots/hw5-loan-returned.webp) («Принято», снова «Свободно: 1 из 1», статус «Возвращена 22.11.2026»).

### Запуск локально

Нужен Docker (Postgres 17 в контейнере) и файл окружения с паролями; сам файл в git не входит, образец имён — ниже.

```bash
npm ci
npm run db:up            # postgres на 127.0.0.1:5432, роли и базы library, library_test создаёт init-скрипт
npm run db:migrate       # миграции 001-004 в dev-базу
npm run db:create-user -- --login LOGIN --role librarian   # пароль читается со stdin; LOGIN замените своим
npm run dev              # API на :3000, UI на http://localhost:5173 (вход: /login/)
npm run test:db          # тесты базы, нужен npm run db:up
npm run test:e2e         # e2e на тестовой базе library_test, сам поднимает npm run dev
```

Не запускайте `test:db` и `test:e2e` одновременно: у них одна база `library_test`. Перенос данных из прежнего
`data/library.json` в Postgres — `npm run db:import` (повторный запуск безопасен, существующие `id` пропускаются).
Чтобы привязать учётку читателя, добавьте `--role reader --reader-id ID`; `id` читателя в интерфейсе не показан,
его находят запросом `docker compose exec -T postgres psql -U postgres -d library -c "select id, name from readers"`.

Переменные файла окружения (только имена и назначение, значения не хранятся в репозитории):

| Переменная                                         | Назначение                                                                                |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `POSTGRES_PASSWORD`                                | пароль суперпользователя Postgres (создание ролей и баз)                                  |
| `LIBRARY_OWNER_PASSWORD`                           | пароль роли `library_owner`: владелец таблиц, миграции, импорт                            |
| `LIBRARY_API_PASSWORD`                             | пароль роли `library_api`: от неё работает API, у роли нет обхода RLS                     |
| `DATABASE_URL`, `MIGRATION_DATABASE_URL`           | строки подключения dev-базы для API и для миграций                                        |
| `TEST_DATABASE_URL`, `TEST_MIGRATION_DATABASE_URL` | то же для `library_test`; имя базы должно оканчиваться на `_test`                         |
| `STORAGE`                                          | `postgres` или `json`; в production без `postgres` сервер не стартует                     |
| `DEEPSEEK_API_KEY`, `DEEPSEEK_MODEL`               | ключ и имя модели AI-подсказки; без ключа маршрут отвечает 503 `AI_DISABLED`              |
| `AI_DAILY_LIMIT`                                   | число обращений к AI на пользователя в сутки (1-1000, по умолчанию 20)                    |
| `CORS_ALLOWED_ORIGINS`                             | разрешённые origin через запятую, вида схема://хост[:порт]                                |
| `TRUST_PROXY`                                      | число доверенных прокси перед API; на VPS за nginx и Caddy нужно `1`, локально `0`        |
| `DB_STATEMENT_TIMEOUT_MS`                          | предел одного запроса к базе, мс (по умолчанию 10000); дольше — 503 `DB_BUSY`             |
| `DB_LOCK_TIMEOUT_MS`                               | предел ожидания блокировки строки, мс (по умолчанию 5000); дольше — 503 `DB_BUSY`         |
| `DB_CONNECTION_TIMEOUT_MS`                         | предел ожидания соединения из пула, мс (по умолчанию 5000); дольше — 503 `DB_UNAVAILABLE` |

### Выкладка

Стек `docker compose` поднимает `postgres`, `api` (роль `library_api`, `STORAGE=postgres`, `TRUST_PROXY=1`) и `web`
(nginx). Порт Postgres в `docker-compose.yml` не публикуется, dev-порт открывает только
`docker-compose.dev.yml` на `127.0.0.1`. Разовые команды идут через сервис `tools` с профилем `tools`: пароль
владельца таблиц есть только в одноразовом контейнере, в долгоживущем `api` его нет (`docker compose exec -T api printenv MIGRATION_DATABASE_URL`
завершается ошибкой). Том с `library.json` смонтирован в `tools` только на чтение.

```bash
# 1. Резервная копия JSON до любых изменений
docker compose cp api:/app/data/library.json ./library-backup.json
# 2. Сборка и запуск
docker compose up -d --build --wait
# 3. Миграции (печатает применённые 001-004)
docker compose --profile tools run --rm tools dist/api/server/cli/migrate.js
# 4. Импорт прежних данных (вариант A: весь library.json с тома)
docker compose --profile tools run --rm tools dist/api/server/cli/import.js --file /app/data/library.json
# 5. Учётка библиотекаря: пароль вводится без эха и не попадает в историю; LOGIN замените своим
read -rs PW; printf '%s' "$PW" | docker compose --profile tools run --rm -T tools dist/api/server/cli/create-user.js --login LOGIN --role librarian; unset PW
```

Не вводите угловые скобки вокруг подстановок: в оболочке `<` читается как перенаправление ввода.
**Никогда не запускайте `docker compose down -v` на VPS:** том Postgres и база удалятся вместе с данными.
Остановить без потери данных — `docker compose stop`.

Что сделано на VPS (https://otus-ai.silentharbor.ru/): автор выполнил шаги выше, импорт — вариант A (Open Question 5):
перенесён весь `library.json` с тома, вместе с демо-записями «Демо-…» проверяющих из ДЗ-4 (импорт идемпотентен,
лишнее потом убирается только ручным SQL); созданы учётка библиотекаря и учётка читателя с привязкой к читателю.
Чек-лист D-13 на публичном адресе (`E2E_BASE_URL=https://otus-ai.silentharbor.ru E2E_REAL_FONT=1`,
`playwright.docker.config.ts`, `release-checklist.spec.ts`, запуск автором на Windows): **7 passed (13.1 с)**, из них два
входа setup и пять тестов чек-листа. Резервная копия JSON сохранена на сервере до миграции.

### AI-фича

Кнопка «Заполнить из текста» на `/v2/` (только библиотекарь): свободный текст о книге уходит на `POST /api/ai/book-draft`,
сервер просит модель вернуть JSON `{ title, author, isbn, copies }` (structured output: `response_format` `json_object`
и проверка ответа zod), форма книги заполняется черновиком, а сохраняет книгу сам библиотекарь кнопкой «Добавить».
Поле, которого нет в тексте, остаётся пустым, а итог черновика называет нераспознанные поля.

- Лимиты: суточная квота на пользователя `AI_DAILY_LIMIT` (таблица `ai_usage` под RLS, счётчик увеличивается атомарно
  до вызова модели и при сбое не возвращается), `max_tokens` 300, таймаут 15 с, текст до 2000 символов.
- Отказы: 400 `VALIDATION_ERROR`, 429 `AI_LIMIT_REACHED`, 422 `AI_NOTHING_FOUND` (в тексте не найдено ни одного поля книги), 502 `AI_UPSTREAM_ERROR` и `AI_BAD_RESPONSE`, 503 `AI_DISABLED`
  (нет ключа), 504 `AI_TIMEOUT`; тексты для интерфейса — в [`docs/api-spec.md`](docs/api-spec.md).
- Ключ только в `DEEPSEEK_API_KEY` на сервере: в ответах, логах и клиенте его нет, тест `never exposes the api key`.
- **DeepSeek вместо OpenRouter и YandexGPT из задания (D-14).** Задание называет OpenRouter или YandexGPT; выбран
  DeepSeek напрямую: свой ключ и учётная запись автора, один вызов HTTP без промежуточного сервиса и без новой
  зависимости (встроенный `fetch`). Имя модели по умолчанию `deepseek-flash`, замена без правки кода через
  `DEEPSEEK_MODEL`: прежнее имя `deepseek-chat` по документации DeepSeek снято 2026-07-24 (решение автора, Open Question 1).
- Живой вызов DeepSeek на публичном сайте подтверждён снимками автора `hw5-ai-live-*` (см. таблицу выше), включая частичный черновик.
- Снимок [`hw5-ai-draft.png`](docs/screenshots/hw5-ai-draft.png) сделан с **подменённым ответом модели**
  (`page.route` в [`hw5-screenshots.spec.ts`](tests/e2e/hw5-screenshots.spec.ts)), это не живой вызов DeepSeek. Тесты AI в сеть не
  ходят: только `fetchImpl` и `page.route`.

### Принятый риск (модуль 5)

- **MCP к базе в режиме `unrestricted`.** Postgres MCP Pro запущен с `--access-mode=unrestricted`, так как пробы RLS
  требуют `set role` и запись; подключение ролью `library_owner` к локальному dev-контейнеру. Правила разрешений
  для `mcp__postgres__*` в `.claude/settings.json` не добавлялись: Claude Code спрашивает подтверждение на каждый
  вызов (Open Question 6). Строка подключения лежит в пользовательской переменной автора, не в репозитории.
- **Текст описания книги уходит во внешний сервис** (DeepSeek, T-08-41). В описание не нужно вставлять персональные
  данные читателей; в лог сервера текст не пишется.
- **PG17.** Задание версию не называет; взят `postgres:17-alpine`, другие версии не проверялись.
- **Демо-записи проверяющих на VPS.** Импорт варианта A перенёс записи ДЗ-4 «Демо-…» в боевую базу.

### Что не подтверждено

- **Дневная квота AI (429) живьём не проверялась.** Живой вызов DeepSeek подтверждён снимками `hw5-ai-live-*`, а отказ
  по исчерпанной квоте проверен только тестами `tests/db/ai-book-draft.test.ts`.
- **Нет команды смены пароля.** Обходной путь: под суперпользователем `postgres` удалить пользователя (сессии и `ai_usage`
  удаляются каскадом) и выполнить `create-user` заново.
- **`id` читателя в интерфейсе не показан.** Для привязки учётки читателя нужен SQL-запрос (команда выше).
- **`npm run check` на Windows красный ровно на одном тесте** `format-and-lint hook script > formats edited file in place with exit code 0`
  (hook вызывает `node_modules/.bin/prettier`, на Windows `ENOENT`); проблема предсуществующая, вне фазы 8, решение автора (принять как отклонение) — в
  [`docs/memory.md`](docs/memory.md), запись 2026-11-22. Зелёный `check` в WSL-копии не проверялся.
- Настоящие телефоны и браузеры, кроме Chromium, как и в модуле 4, не проверялись.

## Модуль 6: Production Ready — контур качества и деплой

Задание — [`docs/homework-6.md`](docs/homework-6.md). Работа сделана в ветке `feat/hw6-production` как
[фаза 9](.planning/phases/09-production-ready-kontur-kachestva-i-deploy/): решения D-01…D-18 — в
[`09-CONTEXT.md`](.planning/phases/09-production-ready-kontur-kachestva-i-deploy/09-CONTEXT.md), 10 планов с отчётами
`09-NN-SUMMARY.md`. Все изменения фазы идут одним ship-PR:
https://github.com/Termogaz/otus-agents-library/pull/26.

Прод: MVP https://otus-ai.silentharbor.ru/v2/ — на нём шли все проверки ДЗ-6, включая агентный e2e; в корне
https://otus-ai.silentharbor.ru/ — прежний интерфейс (VPS, Docker Compose, Caddy с HTTPS). Проверка живости — `GET /api/health`,
готовности с запросом к базе — `GET /api/health/ready`.

| Пункт ДЗ           | Артефакты                                                                                                                                                                                                                                                                      | Команда проверки                                                                                                                                                    | Скриншоты                                                                                                                                                                | Ссылка                                                                                         |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| 1. AI-ревью PR     | агент только для чтения [`.claude/agents/reviewer.md`](.claude/agents/reviewer.md) и hook `reviewer-readonly`; ревью PR #26 на коммите `7b20642`: 0 Critical, 2 Warning, 10 Info; исправления `8690a8a`, `1d373ca`, `0751c20`, ответ с решением по каждой находке — в ленте PR | `npx vitest run tests/unit/workflows.test.ts` — тесты на исправления по ревью                                                                                       | —                                                                                                                                                                        | [ревью](https://github.com/Termogaz/otus-agents-library/pull/26#pullrequestreview-6249278567)  |
| 2. Security-аудит  | [`docs/security-audit.md`](docs/security-audit.md): OWASP Top 10 2021 по коду, `npm audit`, секреты в истории git, заголовки прода; сводка — ниже                                                                                                                              | `npm audit --omit=dev --audit-level=high` (тот же шаг блокирует job `checks`); `npx vitest run tests/unit/security-headers.test.ts tests/unit/nginx-config.test.ts` | —                                                                                                                                                                        | —                                                                                              |
| 3. Тест-сьют       | [`docs/test-matrix.md`](docs/test-matrix.md): матрица ошибочных путей и границ (срок, ввод, cookie, 5xx, отказ модели, гонка на пороге лимита), покрытие до и после                                                                                                            | `npm run coverage`, `npm run coverage:db` (нужен `npm run db:up`)                                                                                                   | —                                                                                                                                                                        | —                                                                                              |
| 4. Агентный e2e    | [`docs/agent-e2e-protocol.md`](docs/agent-e2e-protocol.md): три сценария на проде во встроенном браузере агента — ошибочный вход, выдача и возврат, отказ «Нет свободных экземпляров»                                                                                          | протокол по шагам: ожидаемое и фактическое                                                                                                                          | [ошибка входа](docs/screenshots/hw6-agent-e2e-login-error.png), [выдача](docs/screenshots/hw6-agent-e2e-issued.png), [отказ](docs/screenshots/hw6-agent-e2e-refusal.png) | —                                                                                              |
| 5. CI и блокировка | [`.github/workflows/ci.yml`](.github/workflows/ci.yml) (job `checks`, `db`, `e2e` на каждый PR), защита `main` — [`docs/branch-protection.md`](docs/branch-protection.md) и [`docs/branch-protection.json`](docs/branch-protection.json)                                       | `npx vitest run tests/unit/workflows.test.ts`; `gh api repos/Termogaz/otus-agents-library/branches/main/protection --jq '.required_status_checks.checks'`           | [зелёный пайплайн](docs/screenshots/hw6-ci-green.png), [мердж заблокирован](docs/screenshots/hw6-pr-blocked.png)                                                         | [прогоны ci](https://github.com/Termogaz/otus-agents-library/actions/workflows/ci.yml)         |
| 6. Деплой и health | [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) (после мерджа в `main`), `GET /api/health`, `GET /api/health/ready`, лог запросов JSON-строками — [`src/server/request-log.ts`](src/server/request-log.ts)                                                      | `curl -fsS https://otus-ai.silentharbor.ru/api/health/ready`; `npx vitest run tests/unit/request-log.test.ts`                                                       | [прогон deploy #1](https://github.com/Termogaz/otus-agents-library/actions/runs/48352750539) на коммите мерджа `31d346b` — подраздел «Выкладка и мониторинг»             | [прогоны deploy](https://github.com/Termogaz/otus-agents-library/actions/workflows/deploy.yml) |

### Результаты аудита

| Категория                     | Итог                                                                                                              |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| A01 Broken Access Control     | нет находок                                                                                                       |
| A02 Cryptographic Failures    | 2 Low, принятый риск                                                                                              |
| A03 Injection                 | нет находок                                                                                                       |
| A04 Insecure Design           | 2 Low, принятый риск                                                                                              |
| A05 Security Misconfiguration | 2 Low, исправлено (`dae5d0e`, `24fa923`): `X-Powered-By`, версия nginx, CSP, `X-Frame-Options`, `Referrer-Policy` |
| A06 Vulnerable Components     | 1 Critical, 1 High, 1 Low в зависимостях — исправлено (`b9243d6`)                                                 |
| A07 Auth Failures             | 2 Low, принятый риск                                                                                              |
| A08 Integrity Failures        | 3 Low, принятый риск; A08-2 (секреты деплоя без Environment) закрыт по ревью PR (`8690a8a`)                       |
| A09 Logging/Monitoring        | 1 Low, принятый риск                                                                                              |
| A10 SSRF                      | нет находок                                                                                                       |

- `npm audit --omit=dev`: до — 6 уязвимостей (1 critical, 1 high, 4 moderate), после `npm audit fix` без `--force` — 0;
  полный `npm audit` (с dev) — 0.
- Секретов в git нет: рабочее дерево и вся история проверены по шаблонам ключей и токенов, ротация не нужна.
- Заголовки: до исправления на проде не было CSP, `X-Frame-Options` и `Referrer-Policy`, виден `X-Powered-By: Express`
  и версия nginx. Исправления в коде, на проде подтверждены после автодеплоя (подраздел «Выкладка и мониторинг»).

### Покрытие

`npm run coverage` и `npm run coverage:db`, охват `src/domain/**` и `src/server/**`, порога нет:

| Прогон | Строки до → после | Ветки до → после |
| ------ | ----------------- | ---------------- |
| unit   | 68.06% → 69.25%   | 68.2% → 70.38%   |
| db     | 72.4% → 72.4%     | 59.22% → 59.22%  |

Каждый из 15 новых тестов сначала показан красным (временной мутацией кода), подробности — в
[`docs/test-matrix.md`](docs/test-matrix.md).

### Полный GSD-цикл

- **Verify** — на коммите `2127548`, последовательно (одна база `library_test`):
  - `npm run check`: typecheck, lint, format:check зелёные, `npm test` — 795 из 796 (красный только известный тест hook
    на Windows, см. «Принятый риск»);
  - `npm run test:db` — 113 из 113;
  - `npm run test:e2e` (Playwright) — 90 из 90;
  - агентный e2e на проде дополняет их (пункт 4).
- **Ship** — PR #26 из `feat/hw6-production` в `main`. Пока идёт CI, мердж заблокирован (`mergeStateStatus: BLOCKED`,
  [снимок](docs/screenshots/hw6-pr-blocked.png)); после зелёных `checks`, `db`, `e2e`
  ([снимок](docs/screenshots/hw6-ci-green.png)) — `CLEAN`. Защита `main` с `enforce_admins`: обойти её не может и
  администратор. Мердж делает автор, деплой идёт после мерджа.

### Выкладка и мониторинг

- **Автодеплой.** После мерджа PR #26 push в `main` запустил
  [deploy #1](https://github.com/Termogaz/otus-agents-library/actions/runs/48352750539) на коммите мерджа `31d346b`:
  Success за 9 мин 38 с, включая шаг проверки `/api/health/ready` ([снимок](docs/screenshots/hw6-deploy-run.png)).
- **Health на проде** (2026-12-09, после деплоя):
  - `curl -fsS https://otus-ai.silentharbor.ru/api/health/ready` → `{"status":"ok"}`;
  - `curl -fsS https://otus-ai.silentharbor.ru/api/health` → `{"status":"ok"}`.
- **Заголовки** (`curl -sSI https://otus-ai.silentharbor.ru/api/health`): `Content-Security-Policy` с
  `script-src 'self'` и `frame-ancestors 'none'`, `X-Frame-Options: DENY`,
  `Referrer-Policy: strict-origin-when-cross-origin`, `X-Content-Type-Options: nosniff`; `X-Powered-By` нет — исправление
  A05 из аудита на проде.
- **Мониторинг.** UptimeRobot (бесплатный план) проверяет `https://otus-ai.silentharbor.ru/api/health/ready` раз в
  5 минут, при падении пишет автору на почту. Публичная страница статуса —
  [stats.uptimerobot.com/UKCi9uP3gR](https://stats.uptimerobot.com/UKCi9uP3gR): монитор operational, аптайм 100%
  ([снимок](docs/screenshots/hw6-uptimerobot.png)). Readiness выбран вместо главной: главную отдаёт nginx, и она
  отвечает, даже когда api или база недоступны.
- **Лог api с прода** — [`docs/log-analysis.md`](docs/log-analysis.md): за 2 часа после деплоя 0 ошибок 5xx, только два
  контрольных запроса без входа (401 и 404), шум health-проверок отфильтрован, cookie, токенов и query-строк в логе нет.

### Откат

Revert коммита мерджа через PR, тот же автодеплой выкатывает прошлую версию — раздел «Откат деплоя» в
[`docs/branch-protection.md`](docs/branch-protection.md).

### Принятый риск (модуль 6)

- **Находки аудита Low** A02-1, A02-2, A04-1, A04-2, A07-1, A07-2, A08-1, A08-3, A09-1 — решение автора: учебный проект
  с одним библиотекарем ([`docs/security-audit.md`](docs/security-audit.md), «Решения автора»).
- **Деплой под root по SSH.** Утечка ключа деплоя даёт root на сервере. Смягчение: отдельный ключ с `restrict`,
  строгая проверка ключа хоста, секреты только в Environment `production`, куда пускают только `main`.
- **`style-src 'unsafe-inline'` в CSP**: Radix вставляет `<style>` при открытии диалогов.
- **`npm run check` на Windows красный на одном тесте** `format-and-lint hook script > formats edited file in place with exit code 0`
  (как в модуле 5); в CI на ubuntu тот же набор зелёный.

### Что не подтверждено

- Тестовые книга и читатель «E2E-агент 2026-12-08 23:33» остались на проде: удалить запись с историей выдач нельзя
  (`*_HAS_LOAN_HISTORY`).

## Модуль 7: мульти-агентная разработка — команда агентов в worktree

Задание — [`docs/homework-7.md`](docs/homework-7.md). Работа сделана в ветке `feat/hw7-multi-agent` как
[фаза 10](.planning/phases/10-multi-agentnaya-razrabotka-komanda-agentov-v-worktree/): решения D-01…D-17 — в
[`10-CONTEXT.md`](.planning/phases/10-multi-agentnaya-razrabotka-komanda-agentov-v-worktree/10-CONTEXT.md). Задача для
команды — продление выдачи (домен и API — backend, кнопка «Продлить» в `/v2/` — frontend); сама фича уже в `main`
через [PR #31](https://github.com/Termogaz/otus-agents-library/pull/31) и проверена на проде.

| Пункт ДЗ                             | Артефакты                                                                                                                                                                              |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Роли команды                      | оркестратор (главная сессия) и агенты [`backend`](.claude/agents/backend.md), [`frontend`](.claude/agents/frontend.md), [`reviewer`](.claude/agents/reviewer.md) — подраздел «Команда» |
| 2. Изолированные worktree            | `isolation: worktree` у специалистов, ключи `worktree` в [`.claude/settings.json`](.claude/settings.json), зона записи — hook [`write-scope.ts`](.claude/hooks/write-scope.ts)         |
| 3. Две задачи параллельно            | backend 15:11:53–15:15:10 и frontend 15:11:53–15:14:53 по [журналу](docs/handoff/hw7-run-log.md); контракт и отчёты — подраздел «Handoff»                                              |
| 4. QA и ревью из модуля 6            | агент только для чтения `reviewer` по каждой ветке, затем test:db и e2e на слитой ветке — подраздел «Ревью»                                                                            |
| 5. Фоновый workflow                  | локальная cron-задача `library-nightly-health` — [`docs/hw7-nightly-task.md`](docs/hw7-nightly-task.md), подраздел «Ночная проверка»                                                   |
| 6. Замер «один агент против команды» | [`docs/hw7-measurement.md`](docs/hw7-measurement.md), скрипт [`scripts/agent-usage.ts`](scripts/agent-usage.ts) — подраздел «Замер»                                                    |

### Команда

```mermaid
flowchart LR
  O["Оркестратор<br/>главная сессия"]
  B["backend<br/>worktree, ветка feat/hw7-renew-backend"]
  F["frontend<br/>worktree, ветка feat/hw7-renew-frontend"]
  R["reviewer<br/>только чтение"]
  M["feat/hw7-multi-agent<br/>слияние и проверки"]
  S["Базовая линия: один агент<br/>worktree, ветка feat/hw7-renew-baseline"]
  O -- "контракт hw7-renew-contract.md" --> B
  O -- "контракт и ux-patterns.md" --> F
  B -- "отчёт hw7-backend-report.md" --> O
  F -- "отчёт hw7-frontend-report.md" --> O
  O -- "diff ветки" --> R
  R -- "ревью hw7-review-*.md" --> O
  O -- "слияние --no-ff" --> M
  O -. "тот же контракт, после финиша команды" .-> S
  S -. "отчёт hw7-baseline-report.md" .-> O
```

- **Оркестратор** — главная сессия Claude Code: пишет контракт, запускает агентов, ведёт журнал, сливает ветки,
  запускает test:db и e2e (их нельзя гонять параллельно — одна база `library_test`).
- **backend** — [`.claude/agents/backend.md`](.claude/agents/backend.md): домен, API, оба хранилища, миграция 005, по TDD;
  пишет только в `src/domain/`, `src/server/`, `db/migrations/`, `tests/unit/` и свой отчёт.
- **frontend** — [`.claude/agents/frontend.md`](.claude/agents/frontend.md): кнопка «Продлить» в `/v2/`, демо, e2e;
  пишет только в `src/client-v2/`, `tests/unit/`, `tests/e2e/` и свой отчёт.
- **reviewer** — [`.claude/agents/reviewer.md`](.claude/agents/reviewer.md) из модуля 6: читает diff, пишет Critical,
  Warning, Info; файлы не меняет (hook `reviewer-readonly`).
- Зону записи каждой роли держит hook [`.claude/hooks/write-scope.ts`](.claude/hooks/write-scope.ts): запись вне зоны
  отклоняется (проверено пробным запуском, строка «Проба» в журнале).

### Порядок работы

1. Контракт API и UI — [`docs/handoff/hw7-renew-contract.md`](docs/handoff/hw7-renew-contract.md).
2. backend и frontend запускаются одним сообщением в фоне, каждый в своём worktree от START_SHA `d9c5b1d`.
3. Ревью каждой ветки агентом `reviewer`; при Critical или Warning — исправления тем же агентом и ревью дельты.
4. Слияние веток в `feat/hw7-multi-agent` (`--no-ff`), затем typecheck, lint, format:check, npm test, test:db, e2e.
5. Базовая линия: тот же контракт делает один агент от того же START_SHA, после финиша команды.
6. Замер времени и токенов по журналу и транскриптам.

### Handoff

- Контракт: [`docs/handoff/hw7-renew-contract.md`](docs/handoff/hw7-renew-contract.md); паттерны интерфейса —
  [`docs/handoff/ux-patterns.md`](docs/handoff/ux-patterns.md).
- Отчёты агентов: [`hw7-backend-report.md`](docs/handoff/hw7-backend-report.md),
  [`hw7-frontend-report.md`](docs/handoff/hw7-frontend-report.md),
  [`hw7-baseline-report.md`](docs/handoff/hw7-baseline-report.md).
- Журнал запуска со временем, id агентов и SHA — [`docs/handoff/hw7-run-log.md`](docs/handoff/hw7-run-log.md).

### Ревью

| Ветка                     | Отчёт                                                           | Раунды | Итог последнего раунда        | Исправлений после проверок |
| ------------------------- | --------------------------------------------------------------- | ------ | ----------------------------- | -------------------------- |
| `feat/hw7-renew-backend`  | [`hw7-review-backend.md`](docs/handoff/hw7-review-backend.md)   | 1      | Critical 0, Warning 0, Info 3 | 0                          |
| `feat/hw7-renew-frontend` | [`hw7-review-frontend.md`](docs/handoff/hw7-review-frontend.md) | 1      | Critical 0, Warning 0, Info 5 | 0                          |
| `feat/hw7-renew-baseline` | [`hw7-review-baseline.md`](docs/handoff/hw7-review-baseline.md) | 3      | Critical 0, Warning 0, Info 5 | 1                          |

У базовой линии: раунд 1 — 0/0/6, затем 13 красных e2e и исправление `ffa7a64`, раунд 2 — 0/1/4, раунд 3 — 0/0/5. На
слитой ветке команды: test:db 121 passed, e2e 94 passed.

### Замер

Из [`docs/hw7-measurement.md`](docs/hw7-measurement.md):

| Показатель                                    | Команда                        | Один агент                     |
| --------------------------------------------- | ------------------------------ | ------------------------------ |
| Время по часам, от запуска до финиша          | 15:11:36–15:36:29, 24 мин 53 с | 15:47:30–17:04:02, 76 мин 32 с |
| Токены всего                                  | 13 799 742                     | 11 171 257                     |
| из них cache read                             | 13 250 584                     | 10 212 924                     |
| Агентов (без оркестратора)                    | 4                              | 2                              |
| Раунды ревью                                  | 1 на ветку                     | 3                              |
| Раунды исправлений после слияния или проверок | 0                              | 1                              |

Это одно наблюдение, не статистика: по одному прогону каждого варианта на одной задаче. Как считались токены (дубли
`message.id`, окна главной сессии) и что не посчитано — раздел «Метод» замера.

### Ночная проверка

Локальная задача Claude `library-nightly-health` по cron `0 23 * * *` проверяет прод только на чтение:
`/api/health/ready`, `/api/health` и заголовки безопасности главной, и пишет отчёт в `.local/nightly/<дата>.md` со
строкой `Итог: OK` или `Итог: FAIL (n проверок)`; при FAIL итог виден в отчёте и в History задачи. Настройка и промпт —
[`docs/hw7-nightly-task.md`](docs/hw7-nightly-task.md). Запуски: Run now 2026-12-11 14:47 и плановый 2026-12-11 23:10, оба 7 из 7 OK. Образец — отчёт планового запуска
[`docs/hw7-nightly-sample.md`](docs/hw7-nightly-sample.md).

![История запусков library-nightly-health: плановый 2026-12-11 23:10 и Run now 14:47](docs/screenshots/hw7-cron-runs.png)

На снимке — история задачи в приложении Claude: плановый запуск сегодня в 23:10 и Run now в 14:47 (2026-12-11),
расписание «Ежедневно в ~23:00».

Ограничение (D-14): задача работает, только когда компьютер включён и приложение Claude открыто; пропущенный запуск
виден в списке запусков.

### Что не подтверждено

- Замер — одно наблюдение на одной задаче; вывод о преимуществе команды или одного агента из него не следует.
- Полный e2e базовой линии на `ffa7a64` на Windows не подтверждён из-за сети (принятое отклонение); зелёными были ревью
  и целевой прогон 17 тестов.
- На Windows 19 тестов запуска hook красные (запуск `node_modules/.bin/tsx`); в CI на ubuntu набор зелёный.

## Что не воспроизводится из git

Эти части среды живут вне репозитория или в `.gitignore`. После клонирования их нужно поставить
заново, команды запускать в своём терминале.

| Что                              | Где лежит                                                                   | Как восстановить                                                                            |
| -------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| claude-mem: плагин, worker, база | `~/.claude/plugins/`, `~/.claude-mem/`                                      | установка ниже; база личная, переносить не нужно                                            |
| GSD Core: команды, агенты, hooks | `.claude/gsd-*`, `.claude/{agents,commands,hooks}/gsd-*`                    | `npx @opengsd/gsd-core@1.18.0 --claude --local`                                             |
| Hooks GSD и statusline           | `.claude/settings.local.json`                                               | hooks пишет установщик GSD; statusline — фрагмент ниже                                      |
| Auto memory Claude Code          | `~/.claude/projects/<проект>/memory/`                                       | личная, создаётся сама; общий журнал — `docs/memory.md`                                     |
| Чек-пойнты сжатия                | `.local/checkpoints/last.md`                                                | создаёт hook `PreCompact` при первом сжатии                                                 |
| Служебный файл GSD               | `.planning/state.json`                                                      | создаёт GSD, в git не берётся                                                               |
| Ночная задача ДЗ-7               | `~/.claude/scheduled-tasks/library-nightly-health/`, правила «always allow» | заново по [`docs/hw7-nightly-task.md`](docs/hw7-nightly-task.md)                            |
| Отчёты ночной задачи             | `.local/nightly/`                                                           | создаёт задача при каждом запуске                                                           |
| Транскрипты агентов              | `~/.claude/projects/<проект>/…` (хранятся 30 дней)                          | не восстанавливаются; числа замера — в [`docs/hw7-measurement.md`](docs/hw7-measurement.md) |

**Память claude-mem 15.0.1.** Плагин, worker и база наблюдений лежат в `~/.claude/plugins/` и
`~/.claude-mem/`, база личная и в git не попадает.

```bash
CLAUDE_MEM_TELEMETRY=off DO_NOT_TRACK=1 npx -y claude-mem@15.0.1 install
# провайдер — Anthropic Max Plan (без облачной синхронизации), модель сжатия — Haiku 4.5
npx -y claude-mem@15.0.1 telemetry disable
# маскирование секретов по умолчанию выключено — включить сразу после установки
node -e 'const fs=require("fs"),f=process.env.HOME+"/.claude-mem/settings.json",s=JSON.parse(fs.readFileSync(f,"utf8"));s.CLAUDE_MEM_REDACT_ENABLED="true";s.CLAUDE_MEM_REDACT_GENERIC_ENABLED="true";fs.writeFileSync(f,JSON.stringify(s,null,2)+"\n")'
npx -y claude-mem@15.0.1 restart
npx -y claude-mem@15.0.1 doctor   # ожидается «All required checks passed», worker на :37700
```

Без `CLAUDE_MEM_REDACT_ENABLED` claude-mem сохраняет секреты из вывода команд и в сыром виде, и
в сжатых наблюдениях — это показала канарейка с фальшивым ключом (`docs/memory.md`, шаг 3).
Если `doctor` ругается на `Hook launcher`, удалить глобальный пакет: `npm uninstall -g claude-mem`.

**GSD и `.claude/settings.local.json`.** Команды, агенты и hooks `gsd-*` ставит установщик GSD,
он же пишет их в `.claude/settings.local.json`. Нужен Node ≥ 24 (через nvm).

```bash
npx @opengsd/gsd-core@1.18.0 --claude --local
```

GSD закреплён на версии 1.18.0, подсказку `/gsd-update` в statusline не выполнять.

**Statusline и монитор контекста.** Установщик GSD регистрирует монитор `gsd-context-monitor.js`,
но statusline не включает, а без файла метрик statusline монитор молчит. Добавить в
`.claude/settings.local.json`:

```json
"statusLine": {
  "type": "command",
  "command": "node \"${CLAUDE_PROJECT_DIR:-$PWD}\"/.claude/hooks/gsd-statusline.js"
}
```

Шкала появляется после первого ответа в сессии. WARNING монитора приходит при остатке ≤35% до порога
сжатия, CRITICAL — при ≤25%.

Если npm ходит через локальный прокси и падает с `ECONNRESET`, все команды выше запускать через
`env -u http_proxy -u https_proxy -u HTTP_PROXY -u HTTPS_PROXY`.

## Структура

```text
src/domain/   бизнес-правила: чистые функции без I/O
src/server/   Express: маршруты, валидация zod, хранилище
src/client/   React UI, прежний вариант на /
src/client-v2/
              прототип и MVP: компоненты shadcn, Tailwind, демо-адаптер (demo/), сценарии прототипа
v2/           страница Vite для /v2/; prototype/ — для /prototype/
tests/unit/   Vitest; tests/e2e/ — Playwright
docker/       nginx.conf; вместе с Dockerfile и docker-compose.yml — сборка и запуск в контейнерах
data/         seed.json — демо-данные для пустого тома
docs/         about.md (отчёт ДЗ-1), architecture.md (среда агента), memory.md (журнал),
              context-usage.md, security-checklist.md, screenshots/,
              handoff/ (PRD, истории, UX), research/ (аналоги), mockups/ (макет)
DESIGN.md     визуальная система: цвета, типографика, компоненты
.planning/    GSD: ROADMAP, REQUIREMENTS, STATE, фазы, карта кода
.claude/      rules, skills, agents, hooks, settings.json
.mcp.json     Playwright MCP для проверки UI агентом
```
