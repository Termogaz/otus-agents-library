# Phase 10: Мульти-агентная разработка: команда агентов в worktree - Context

**Gathered:** 2026-12-10
**Status:** Ready for planning

<domain>
## Phase Boundary

ДЗ-7 (`docs/homework-7.md`), ветка `feat/hw7-multi-agent`. Мини dev-team из AI выполняет одну фичу проекта, продление выдачи, двумя параллельными задачами.

- Оркестратор (главная сессия) пишет контракт API (handoff) до кода и запускает двух специалистов.
- Агент `backend` в своём worktree делает домен, миграцию и API по TDD.
- Агент `frontend` в своём worktree делает кнопку «Продлить» в `/v2/` и e2e-сценарий.
- Результат каждого агента проверяет `reviewer` (модуль 6) до слияния.
- Отдельно: фоновая cron-задача с ночным отчётом.
- Замер времени и токенов «один агент vs команда».
- В README раздел «Модуль 7»: схема команды, артефакты handoff, результаты замера.

Вне фазы: пени и долг (R3–R6 из 04-SPEC), продление читателем, изменения старого клиента `/`.

</domain>

<decisions>
## Implementation Decisions

### Объём фичи
- **D-01:** Делается только продление из `04-SPEC.md`:
  - R1: срок +14 дней от текущего `dueAt`, не больше 2 продлений.
  - R2: порядок отказов `LOAN_ALREADY_RETURNED` → `LOAN_OVERDUE` → `RENEWAL_LIMIT_REACHED`. Код `READER_HAS_DEBT` не делается, долга нет.
  - R7: только маршрут renew.
  - R8: только кнопка продления.

  Из 04-CONTEXT переносятся:
  - `LoanPolicy.maxRenewals = 2` в `DEFAULT_LOAN_POLICY`;
  - `renewLoan` в `src/domain/loans.ts` рядом с `returnBook`;
  - поле `renewalCount: number`, по умолчанию 0;
  - путь `POST /api/loans/:id/renew`; 409 с кодом отказа; 404 `LOAN_NOT_FOUND`.
- **D-02:** Продлевает только `librarian`: `access('librarian')`, как у `/return`. Читатель получает 403 по общей схеме ролей.
- **D-03:** Работают оба хранилища. **Reversibility:** one-way. Миграция 005 меняет схему БД на проде, а поле JSON меняет формат сохранённых данных.
  - Postgres: миграция `db/migrations/005-*.sql` добавляет `loans.renewal_count integer not null default 0`.
  - JSON: поле `renewalCount`; если в старой записи поля нет, оно читается как 0. Существующие файлы остаются совместимыми. Researcher проверяет, что это не нарушает правило AGENTS.md «формат данных без миграции не менять». Если нарушает, нужна явная миграция или нормализация при чтении.
- **D-04:** UI в `/v2/`:
  - кнопка «Продлить» у невозвращённой выдачи;
  - после успеха строка статуса с новым сроком;
  - в строке выдачи «продлена N из 2»;
  - русский текст отказа для каждого кода в клиентском api.

  API выдач (`GET /api/loans`, ответ renew) возвращает `renewalCount`. Обновить `docs/api-spec.md`.

### Запуск команды
- **D-05:** Агенты — файлы `.claude/agents/backend.md` и `.claude/agents/frontend.md`. В каждом свои правила, свой список tools и PreToolUse hook, который ограничивает запись по путям (по образцу `reviewer-readonly.ts`, закреплён unit-тестом).
  - `backend` пишет только в `src/domain`, `src/server`, `db/migrations`, `tests/unit` и в свой отчёт handoff.
  - `frontend` пишет только в `src/client-v2`, `tests/e2e` и в свой отчёт.
  - Чтение и запись `.env*` запрещены обоим.
- **D-06:** Оркестратор запускает оба субагента в фоне параллельно через `isolation: worktree`.
  - Ветки: `feat/hw7-renew-backend`, `feat/hw7-renew-frontend`.
  - После review обе локально сливаются в `feat/hw7-multi-agent`.
  - В `main` идёт один PR.
- **D-07:** Handoff в Markdown:
  - до запуска оркестратор пишет и коммитит `docs/handoff/hw7-renew-contract.md`: маршрут, тело, ответы, коды, поле `renewalCount`, тексты UI;
  - каждый агент в конце пишет `docs/handoff/hw7-<роль>-report.md`: что сделано, коммиты, тесты, вопросы, токены и время.
- **D-08:** Интеграция:
  - `frontend` работает по контракту с заглушками и unit-тестами и готовит e2e-сценарий;
  - e2e и `npm run check` запускает оркестратор на слитой ветке;
  - `test:db` и `test:e2e` используют одну базу и одновременно не запускаются.
- **D-09:** Review до слияния:
  - `reviewer` проверяет ветку каждого агента и пишет отчёт в `docs/handoff/hw7-review-<роль>.md`;
  - Critical и Warning исправляет тот же агент: оркестратор продолжает его через SendMessage, после этого повторный review;
  - сливать можно только при 0 Critical и 0 Warning.
- **D-10:** Лимиты:
  - специалисты и reviewer работают на Sonnet с `maxTurns`;
  - HITL: при новом пакете, расхождении с контрактом или тесте, который не удаётся сделать зелёным, агент останавливается и пишет вопрос в отчёт, а не обходит проблему.

### Замер «один агент vs команда»
- **D-11:** Базовая линия:
  - один субагент general-purpose делает всю задачу (backend и frontend);
  - стартует с того же коммита и по тому же контракту в отдельном worktree;
  - не запускается одновременно с командой (общая база `library_test`);
  - его ветка не сливается.
- **D-12:** Финиш у обоих вариантов одинаковый: зелёные `npm run check` и e2e плюс один review.
  - Команда считается целиком: специалисты, review, исправления, слияние оркестратором.
  - Время — по часам, от запуска до финиша.
- **D-13:** Токены берутся из отчётов агентов и из своего скрипта, который разбирает JSONL сессий; новых пакетов нет. Итоговая таблица — в `docs/hw7-measurement.md` и в README.

### Ночная cron-задача
- **D-14:** Механизм: локальная запланированная задача приложения Claude (desktop) с cron-выражением. Ограничение записать в README: работает, только когда компьютер и приложение включены.
- **D-15:** Проверяется только здоровье прода:
  - `GET /api/health/ready` и `GET /api/health`;
  - заголовки безопасности на `https://otus-ai.silentharbor.ru/`.

  Для критерия ДЗ «настроен 1 фоновый workflow» этого достаточно. Проект не расширяется: `npm run check`, `npm audit` и статус CI/PR не входят (автор: расширять, только если не хватает для ДЗ).
- **D-16:** Отчёт и права:
  - отчёт пишется в `.local/nightly/<дата>.md` (вне git); при сбое — уведомление;
  - задача только читает: ничего не исправляет, не коммитит, не публикует;
  - один образец отчёта копируется в `docs/` для README.
- **D-17:** Доказательство в README: один ручной «run now» и один настоящий ночной прогон, их отчёт и снимок списка прогонов.

### Claude's Discretion
- Имя миграции 005, точный cron (ночное время) и формат отчёта.
- Значения `maxTurns`.
- Точная разметка строки «продлена N из 2» в рамках DESIGN.md.
- Устройство скрипта разбора JSONL.
- Схема команды в README (Mermaid или ASCII).

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Задание и фича
- `docs/homework-7.md` — шаги 1–6, критерии, решения автора 2026-12-10.
- `.planning/phases/04-discovery-prodlenie-i-peni/04-SPEC.md` — R1, R2, R7, R8 для продления; ограничение «без новых npm-зависимостей».
- `.planning/phases/04-discovery-prodlenie-i-peni/04-CONTEXT.md` — `maxRenewals`, `renewLoan`, `renewalCount`, коды и путь.
- `docs/api-spec.md` — спека API; добавить renew и `renewalCount`.

### Команда, review, процесс
- `.planning/phases/09-production-ready-kontur-kachestva-i-deploy/09-CONTEXT.md` — reviewer read-only в чистом контексте, Critical/Warning/Info с `file:line`, публикация на GitHub только после «да» автора, защита main (checks, db, e2e).
- `.claude/agents/reviewer.md` — образец файла агента.
- `.claude/hooks/reviewer-readonly.ts` — образец PreToolUse hook для ограничений по путям.
- `.claude/settings.json` — permissions и hooks проекта.
- `AGENTS.md` — правила проекта (TDD, коммиты, запреты, ловушки `library_test`).
- `.claude/rules/domain.md` — правила слоя domain. Файла `rules/e2e.md` нет.

### Код
- `src/domain/loans.ts` — `returnBook`, политика выдачи.
- `src/server/app.ts` — `GET /api/loans` (~267), `POST /api/loans/:id/return` (~301).
- `src/server/json-file-repository.ts` — режим JSON.
- `db/migrations/` — 001–004, следующая 005.
- `src/client-v2/` — UI `/v2/`.
- `docs/handoff/` — существующие handoff ДЗ-3, образец формата.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `returnBook` и проверки выдачи в `src/domain/loans.ts` — образец для `renewLoan`.
- Маршрут `/return` с `access('librarian')` и `serial()` — образец для `/renew`.
- `reviewer-readonly.ts` с тестом — образец hook-ограничений для backend и frontend.
- Строка «Вернуть» и `useBusy` в client-v2 (07-04) — образец кнопки «Продлить».

### Established Patterns
- Отказы домена — типизированный результат с кодом; API отвечает 4xx с кодом.
- `now: Date` передаётся параметром.
- Выдача и возврат в Postgres блокируют строки (`for update`, 08-05); продление тоже блокирует строку выдачи.
- RLS FORCE на `loans`: новая колонка доступна через существующие политики.

### Integration Points
- Репозиторий: два хранилища (JSON и Postgres) за одним интерфейсом.
- Карта кодов ошибок в клиентском api client-v2.
- e2e на Postgres `library_test` через storageState (08-10).

</code_context>

<specifics>
## Specific Ideas

- Worktree может не иметь `node_modules` и файла окружения для `test:db`. Researcher выясняет, как агенту запустить тесты в worktree, не читая `.env*` (например, `LOCAL_ENV_FILE` или запуск от оркестратора).
- Known: hook format-and-lint на Windows падает с `spawnSync prettier ENOENT` (принятое отклонение 08-14). Учесть при работе агентов.

</specifics>

<deferred>
## Deferred Ideas

- Пени, долг, отметка оплаты (SPEC R3–R6) — отдельная фаза.
- Продление читателем своей выдачи.
- `npm run check`, `npm audit` и статус CI/PR в ночной задаче — не выбраны, для ДЗ не нужны.

</deferred>

---

*Phase: 10-multi-agentnaya-razrabotka-komanda-agentov-v-worktree*
*Context gathered: 2026-12-10*
