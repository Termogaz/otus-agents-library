# Roadmap: Библиотека — учебный полигон OTUS «ИИ-агенты»

## Overview

Веха v1.0 — это ДЗ-2 курса: не новые фичи приложения, а агентно-ориентированный пайплайн
вокруг уже готового MVP. Путь вехи: сначала зафиксировать точку «до» и закрыть известные
обходы запретов (до того, как память начнёт записывать вывод инструментов), затем подключить
память агента вместе с быстрыми командами и auto hooks, потом настроить управление контекстом
и снять снимки «после» на том же сценарии. Discovery «продление и пени» идёт отдельной фазой
без изменений в `src/` и `tests/` и зависит только от фазы 1. Документы, README «Модуль 2»
и PR — последними, потому что описывают уже построенное. Готово, когда проверяющий по README
находит для каждого пункта ДЗ-2 артефакт в git, команду проверки и скриншот.

## Milestones

- ✅ **v1.0 ДЗ-2: агентно-ориентированный пайплайн** - Phases 1-5 (shipped 2026-10-26, тег `hw2-submitted`)
- 🚧 **ДЗ-3: продуктовая аналитика и визуальная концепция** - Phase 6 (код не пишется, только контекст и план)
- 🚧 **ДЗ-4: быстрое прототипирование и сборка MVP** - Phase 7

## Phases

**Нумерация фаз:**
- Целые номера (1, 2, 3): плановая работа вехи
- Дробные номера (2.1, 2.2): срочные вставки (помечаются INSERTED)

Дробные фазы выполняются между соседними целыми по порядку номеров.

- [x] **Phase 1: Базовая линия, единый план и гигиена безопасности** - снимки «до», план в GSD, security-checklist, закрытые обходы `.env` и правок `.claude/` (completed 2026-10-25)
- [x] **Phase 2: Память агента, быстрые команды и auto hooks** - claude-mem с канарейкой и запасным вариантом, skills `/lib-*`, hooks `SessionStart` и `PreCompact` с тестами (completed 2026-10-26)
- [x] **Phase 3: Управление контекстом** - порог автосжатия, восстановление позиции после сжатия, statusline, снимки «после» и политика контекста (completed 2026-10-26)
- [x] **Phase 4: Discovery «продление и пени»** - `/gsd-explore` → SPEC → CONTEXT с открытыми вопросами, без кода (completed 2026-10-26)
- [x] **Phase 5: Архитектура, README и сдача** - `docs/architecture.md`, README «Модуль 2», PR в `main`, тег `hw2-submitted` (completed 2026-10-26)
- [ ] **Phase 6: Продуктовая аналитика и визуальная концепция** - аналоги, критика PRD, UX-паттерны, цвета, `DESIGN.md`, план без реализации
- [x] **Phase 7: Быстрое прототипирование и сборка MVP** - второй вариант фронта на Tailwind и shadcn/ui: прототип `/prototype/`, MVP `/v2/`, Docker и nginx, хостинг (completed 2026-11-16)
- [x] **Phase 8: Бэкенд на PostgreSQL с AI-агентом** - схема в `architecture.md`, БД и MCP, auth и RLS, API через TDD, фронт на живом API, README «Модуль 5» (completed 2026-11-22)
- [x] **Phase 9: Production Ready: контур качества и деплой** - AI-ревью PR, security-аудит, тесты error paths и границ, e2e агентом с браузером, CI с блокировкой мерджа, деплой с health check и мониторингом, README «Модуль 6» (completed 2026-12-09)
- [x] **Phase 10: Мульти-агентная разработка: команда агентов в worktree** - роли backend, frontend, reviewer в worktree, продление выдачи командой, ревью до 0/0, ночная задача, замер против одного агента, README «Модуль 7» (completed 2026-12-11)

## Phase Details

### Phase 1: Базовая линия, единый план и гигиена безопасности

**Goal**: Точка «до» зафиксирована, план вехи ведётся в одном месте (GSD), известные обходы запретов закрыты до подключения памяти, а сама фаза проходит полный цикл GSD
**Depends on**: Nothing (first phase)
**Requirements**: PLAN-01, PLAN-02, PLAN-04, SEC-01, SEC-02, SEC-03
**Success Criteria** (what must be TRUE):
  1. До любых изменений среды в `docs/screenshots/` лежат снимки `/context` и `/usage` «до», а сценарий, на котором они сняты, записан так, чтобы повторить его для снимков «после» (база для CTX-04)
  2. `/gsd-progress` показывает веху ДЗ-2 и текущую фазу; `docs/plan.md` стал указателем на `.planning/`, а правило про прогресс в `AGENTS.md` (согласованное с автором) ведёт туда же — `grep -rn "docs/plan.md" AGENTS.md CLAUDE.md docs .planning` не находит противоречащих инструкций
  3. `docs/security-checklist.md` содержит пункты из `CONCERNS.md` и ДЗ-1, у каждого — команда проверки и статус «закрыт / открыт / воспроизводим из git»
  4. Попытки `cat ./.env`, `grep … .env` и чтение `.env` по относительному пути через `reviewer` отклоняются, и это закреплено тестами Vitest; правка файла в `.claude/` агентом вызывает запрос подтверждения; `npm run check` зелёный
  5. В каталоге фазы 1 в `.planning/phases/` есть `PLAN.md`, итог выполнения и `VERIFICATION.md` — фаза прошла полный цикл GSD

**Plans:** 9/9 plans complete (5 executed, 4 gap closure)

Plans:
**Wave 1**
- [x] 01-01-PLAN.md — единый источник плана: `CLAUDE.md` → `.planning/STATE.md`, строки 9/72 `AGENTS.md`, `docs/plan.md` — указатель, roadmap в `PROJECT.md` (PLAN-01, PLAN-02; волна 1)
- [x] 01-02-PLAN.md — закрыть чтение `.env` через аргументы Bash и `reviewer`: `secret-names.ts`, `protect-files`, `reviewer-readonly`, шаблон grep — не путь, тесты Vitest (SEC-02; волна 1)
- [x] 01-04-PLAN.md — второй слой permissions: deny `Read(**/.env*)` и Bash-шаблоны, ask `Edit(./.claude/**)`, регрессионный тест `settings.json` (SEC-02, SEC-03; волна 1)
- [x] 01-06-PLAN.md — gap closure: токенизатор `shell.ts` как bash (CR-01…CR-04, heredoc вне кавычек), хвост секретного имени и `isSecretOperand` в `secret-names.ts` (WR-02) (SEC-02; волна 1)

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 01-05-PLAN.md — остальные обходы Bash (`< .env`, `bash -c`, `--опция=`), `git add -f`, решение `ask` для записи в `.claude/` через Bash (SEC-02, SEC-03; волна 2)
- [x] 01-07-PLAN.md — gap closure: `protect-files` — операнды `=@:` (CR-06), fail-closed при немоделируемых конструкциях (CR-05), `ask` для рекурсивного grep по корню (WR-04) (SEC-02; волна 2)

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 01-03-PLAN.md — `docs/security-checklist.md`, итог фазы в `docs/memory.md`, единая ручная проверка конца фазы (SEC-01, PLAN-04; волна 3)
- [x] 01-08-PLAN.md — gap closure: обёртки и писатели записи (WR-01), `git add -f` с глобальными опциями и `.envrc` в `.gitignore` (WR-03), reviewer — операнды `git diff/show/log` и запрет `--no-index` (CR-07) (SEC-02, SEC-03; волна 3)

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 01-09-PLAN.md — gap closure: правдивые статусы `docs/security-checklist.md`, уточнение в `docs/memory.md`, README — прогресс в `.planning/` (SEC-01, PLAN-02; волна 4)

### Phase 2: Память агента, быстрые команды и auto hooks

**Goal**: Новая сессия продолжает работу без пересказа: агент помнит факты прошлых сессий (claude-mem или аналог), при старте получает дайджест позиции, а частые действия запускаются короткими командами
**Depends on**: Phase 1
**Requirements**: MEM-01, MEM-02, MEM-03, MEM-04, HOOK-01, HOOK-02, HOOK-03, HOOK-04
**Success Criteria** (what must be TRUE):
  1. claude-mem 15.0.1 работает с локальным провайдером, телеметрия и облачная синхронизация выключены, `npx claude-mem doctor` зелёный; канарейка — фальшивый ключ, выведенный в сессии, — не находится в базе памяти в `~/.claude-mem/`
  2. В новой сессии B агент воспроизводит факт из сессии A, которого нет ни в одном файле репозитория; обе сессии сняты скриншотами
  3. Новая сессия начинается с дайджеста hook'а `SessionStart` из закоммиченного `.claude/settings.json` — ветка, позиция GSD, верхняя запись `docs/memory.md`, не больше 3 КБ; при выключенном claude-mem запасной вариант (auto memory + `docs/memory.md` + дайджест) так же возвращает агенту контекст прошлой сессии
  4. Команды `/lib-check`, `/lib-status`, `/lib-handoff`, `/lib-commit` доступны в сессии и делают заявленное; команды с побочными эффектами запускаются только явным вызовом
  5. Ручной `/compact` оставляет файл чек-пойнта в игнорируемом git каталоге, а `PreCompact` завершается с кодом 0 даже при ошибке; логика hooks покрыта тестами Vitest, `npm run check` зелёный

**Первый шаг, до подключения памяти — выполнен 2026-10-25 (`8ca5e50`, `278776c`)** (перенесён из фазы 1 по решению автора, см. overrides в `01-VERIFICATION.md`): закрыть обходы CR-01…CR-03, WR-01, WR-03, WR-04 из `01-REVIEW.md` в `protect-files` и `reviewer-readonly` обычным TDD-шагом без GSD и вернуть строкам чек-листа статус «закрыт».

**Режим работы**: без агентов GSD — шаги по схеме `AGENTS.md` (ветка, TDD, `npm run check`, коммит, `docs/memory.md`); прогресс отмечается в `.planning/` вручную.

**Plans**: без PLAN.md — 8 шагов по схеме `AGENTS.md`, итоги в `docs/memory.md` (шаги 1–8)

### Phase 3: Управление контекстом

**Goal**: Контекст сессии управляем: сжатие срабатывает по обоснованному порогу, не теряет позицию работы, а эффект виден на снимках «до» и «после» одного сценария
**Depends on**: Phase 2
**Requirements**: CTX-01, CTX-02, CTX-03, CTX-04
**Success Criteria** (what must be TRUE):
  1. Порог автосжатия задан в закоммиченных настройках (`autoCompactWindow` или подтверждённый для установленной версии Claude Code аналог), обоснование значения записано
  2. После ручного `/compact` и после автосжатия агент в первом же ответе называет текущую фазу, ветку и шаг — из чек-пойнта, который вернул `SessionStart(compact)`
  3. Statusline GSD показывает заполнение контекста, а монитор контекста выдаёт предупреждение при пересечении порога (снимок)
  4. Снимки `/context` и `/usage` «после» сняты на том же сценарии, что снимки «до» из фазы 1, и лежат рядом с подписями (модель, окно, что включено); политика контекста — когда `/compact`, когда `/clear`, что сохранять — записана в `AGENTS.md` или README

**Plans**: TBD

### Phase 4: Discovery «продление и пени»

**Goal**: Следующая веха получает согласованную через GSD спецификацию продления и пеней с явными открытыми вопросами — без изменений кода и тестов приложения
**Depends on**: Phase 1
**Requirements**: DISC-01, DISC-02
**Success Criteria** (what must be TRUE):
  1. Discovery пройден командами GSD по цепочке `/gsd-explore` → SPEC → CONTEXT: в каталоге фазы 4 есть SPEC с журналом интервью, прошедший порог неоднозначности GSD, и CONTEXT с отложенными идеями
  2. В SPEC перечислены открытые вопросы: срок и число продлений, ставка и потолок пени, блокировка выдачи должникам, миграция формата хранилища
  3. `git diff --stat ca429d0 -- src tests` пуст (`ca429d0` — последний коммит перед фазой 4) — Discovery не изменил ни код, ни тесты
  4. Итог Discovery сформулирован несколькими строками «решили / отложили», готовыми для README «Модуль 2»

**Plans**: TBD

### Phase 5: Архитектура, README и сдача

**Goal**: Проверяющий по README «Модуль 2» находит для каждого пункта ДЗ-2 артефакт, команду проверки и скриншот, понимает архитектуру среды агента и получает PR с зелёной проверкой
**Depends on**: Phase 1, Phase 2, Phase 3, Phase 4
**Requirements**: PLAN-03, DOC-01, DOC-02
**Success Criteria** (what must be TRUE):
  1. `docs/architecture.md` описывает построенную среду агента по слоям — инструкции, планирование, память, hooks, контекст — и ссылается на `.planning/codebase/ARCHITECTURE.md`; все упомянутые в нём файлы существуют в репозитории
  2. README «Модуль 2» содержит таблицу «пункт ДЗ → артефакт → команда → скриншот» по всем пяти пунктам задания; ссылки открываются, команды выполняются
  3. В README есть раздел «Что не воспроизводится из git» (данные claude-mem, `settings.local.json`, statusline, файлы GSD) с командами восстановления
  4. `npm run check` зелёный на `feat/module-2`; PR `feat/module-2` → `main` открыт с заголовком и описанием на русском, в коммитах и PR нет атрибуции агента
  5. Тег `hw2-submitted` поставлен автором вручную; GSD тегов вида `v1.0` не создавал

**Plans**: TBD

### Phase 6: Продуктовая аналитика и визуальная концепция

**Goal**: Собран контекст и проработана визуальная концепция интерфейса библиотеки; по ним составлен план изменения `src/client`, который можно выполнить отдельно. Код в этой фазе не пишется, `/gsd-execute-phase` не запускается. Контекст: `docs/handoff/context.md` (карта и ограничения), `docs/handoff/prd.md`, `docs/handoff/user-stories.md`, `docs/handoff/prd-review.md`, `docs/research/competitors.md`, `docs/handoff/ux-patterns.md`, `DESIGN.md`
**Depends on**: Phase 1
**Requirements**: FR-1..FR-6, NFR-1..NFR-3 из `docs/handoff/prd.md` (не из `.planning/REQUIREMENTS.md`, там требования ДЗ-2)
**Success Criteria** (what must be TRUE):
  1. `docs/research/competitors.md` разбирает минимум три аналога и фиксирует, что берём и что нет
  2. `CONTEXT.md` фазы содержит решения автора, принятые через `/gsd-discuss-phase`
  3. `docs/handoff/ux-patterns.md` описывает экраны как разделы и состояния одной страницы, переходы и обработку ошибок
  4. `DESIGN.md` задаёт цвета с ролями и рассчитанным контрастом, типографику, отступы, компоненты и состояния; статичный макет главного экрана снят на скриншот
  5. `PLAN.md` фазы создан через `/gsd-plan-phase` и покрывает FR-1..FR-6 и NFR-1..NFR-3; `src/client` не изменён

**Plans**: 4 plans

Plans:
**Wave 1**
- [ ] 06-01-PLAN.md — итог действия у кнопки и блокировка повторного клика (FR-2, FR-3, FR-5, S-2)

**Wave 2** *(blocked on Wave 1 completion)*
- [ ] 06-02-PLAN.md — состояния данных, порядок выдач, подсказки, таблица читателей (FR-1, FR-2, FR-4, FR-6, S-3)

**Wave 3** *(blocked on Wave 2 completion)*
- [ ] 06-03-PLAN.md — визуальная система и раскладка (FR-4, NFR-1, NFR-2)

**Wave 4** *(blocked on Wave 3 completion)*
- [ ] 06-04-PLAN.md — приёмка: основной сценарий, токены и размер CSS, снимки «после» (NFR-3, S-1)

### Phase 7: Быстрое прототипирование и сборка MVP

**Goal**: У библиотеки есть второй вариант интерфейса на библиотеках курса: кликабельный прототип на демо-данных и MVP на настоящем API; текущий интерфейс и его e2e не меняются; приложение собирается в Docker с nginx и доступно по публичной ссылке. Задание: `docs/homework-4.md`. Решения автора и план шагов: `docs/memory.md`, запись 2026-11-13
**Depends on**: Phase 6
**Requirements**: пункты 1–4 `docs/homework-4.md`; FR-1..FR-6, NFR-1, NFR-2 из `docs/handoff/prd.md` для `/v2/`. NFR-3 (без новых зависимостей) действует только для текущего интерфейса `/`
**Success Criteria** (what must be TRUE):
  1. `DESIGN.md` сопоставляет свои токены с токенами shadcn/ui и содержит исключение: анимации разрешены только в `/prototype/` и `/v2/` (пункт 1 ДЗ)
  2. `/prototype/` — кликабельный прототип на Tailwind и shadcn/ui с демо-данными в памяти браузера: открывается без API, основной сценарий проходит, показаны восемь состояний макета (пункт 2 ДЗ)
  3. `/v2/` — MVP на тех же компонентах и настоящем API: FR-1..FR-6 закрыты e2e, цвета берутся только из токенов, при 390 px нет горизонтальной прокрутки страницы (пункт 3 ДЗ)
  4. Текущий интерфейс `/` работает как раньше: `tests/e2e/loans.spec.ts` и `tests/e2e/smoke.spec.ts` проходят без правок; между вариантами есть ссылки переключения
  5. `docker compose up` поднимает nginx со статикой и прокси `/api` в контейнер Node; данные лежат на томе, при пустом томе загружаются демо-данные; основной сценарий e2e проходит на адресе контейнера
  6. Есть публичная ссылка на Vercel или TimeWeb Cloud, по ней проходит чек-лист перед показом: окно инкогнито, 375 px, заголовок вкладки, консоль без ошибок, нет 404 (пункт 4 ДЗ)
  7. README «Модуль 4» содержит таблицу «пункт ДЗ → артефакт → команда → скриншот → ссылка»; `npm run check` и `npm run test:e2e` зелёные

**Plans**: 10/10 plans complete

Plans:
**Wave 1**
- [x] 07-01-PLAN.md — согласие на пакеты, Tailwind 4, три страницы Vite, токены DESIGN.md в стилях (HW4-2, HW4-3)

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 07-10-PLAN.md — shadcn/ui, Motion, соответствие токенов в DESIGN.md (HW4-1, HW4-3)

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 07-02-PLAN.md — демо-адаптер в памяти браузера и решение Q1 о правилах выдачи (HW4-2)

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 07-03-PLAN.md — seed, сборка сервера, Dockerfile, compose, nginx (HW4-4)

**Wave 5** *(blocked on Wave 4 completion)*
- [x] 07-04-PLAN.md — `/v2/` на настоящем API: итог действия у кнопки, блокировка повторного клика (HW4-3, FR-2, FR-3, FR-5)

**Wave 6** *(blocked on Wave 5 completion)*
- [x] 07-05-PLAN.md — состояния данных, порядок выдач, подсказки, таблица читателей (HW4-3, FR-1, FR-2, FR-4, FR-6)

**Wave 7** *(blocked on Wave 6 completion)*
- [x] 07-06-PLAN.md — раскладка 360–1440 px, анимации Motion, ссылки между вариантами (HW4-1, HW4-3, NFR-1, NFR-2)

**Wave 8** *(blocked on Wave 7 completion)*
- [x] 07-07-PLAN.md — прототип `/prototype/` на демо-данных: восемь состояний, основной сценарий, снимки прототипа (HW4-2)

**Wave 9** *(blocked on Wave 8 completion)*
- [x] 07-08-PLAN.md — чек-лист перед показом, основной сценарий на сервере, снимки MVP, проверка Docker автором (HW4-4, NFR-1)

**Wave 10** *(blocked on Wave 9 completion)*
- [x] 07-09-PLAN.md — выбор хостинга автором, публикация, README «Модуль 4» (HW4-4, HW4-1, HW4-2, HW4-3)

## Progress

**Execution Order:**
Фазы выполняются по порядку номеров: 1 → 2 → 3 → 4 → 5. Фаза 4 зависит только от фазы 1
и может идти раньше фаз 2–3 или между ними; фаза 5 — строго последней в вехе ДЗ-2. Фаза 6 относится к ДЗ-3, фаза 7 — к ДЗ-4, фаза 8 — к ДЗ-5.

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Базовая линия, единый план и гигиена безопасности | 9/9 | Complete    | 2026-10-25 |
| 2. Память агента, быстрые команды и auto hooks | -/- (без планов) | Complete | 2026-10-26 |
| 3. Управление контекстом | -/- (без планов) | Complete | 2026-10-26 |
| 4. Discovery «продление и пени» | -/- (без планов) | Complete | 2026-10-26 |
| 5. Архитектура, README и сдача | -/- (без планов) | Complete | 2026-10-26 |
| 6. Продуктовая аналитика и визуальная концепция | 0/4 | Planned | - |
| 7. Быстрое прототипирование и сборка MVP | 10/10 | Complete    | 2026-11-16 |
| 8. Бэкенд на PostgreSQL с AI-агентом | 14/14 | Complete    | 2026-11-22 |
| 9. Production Ready: контур качества и деплой | 10/10 | Complete    | 2026-12-09 |

### Phase 8: Бэкенд на PostgreSQL с AI-агентом

**Goal:** ДЗ-5 (`docs/homework-5.md`): схема данных из PRD в `docs/architecture.md`, БД с подключением агента через MCP, auth и RLS с негативными тестами доступа, API по спеке через TDD (CRUD и бизнес-сценарий), фронт `/v2/` на живом API с обработкой ошибок и CORS, опционально AI-фича; README «Модуль 5». Развилки согласуются с автором до реализации
**Requirements**: HW5-1..HW5-5 — пункты 1–5 `docs/homework-5.md`; HW5-AI — опциональный AI-пункт; HW5-README — критерий оценки (README, скриншот, ссылка на GitHub). Решения D-01..D-17 — `08-CONTEXT.md`
**Depends on:** Phase 7
**Plans:** 14/14 plans complete

Plans:
**Wave 1**
- [x] 08-01-PLAN.md — письменная спека API и схема данных до кода, окружение автора для БД (HW5-1, HW5-4)

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 08-02-PLAN.md — PostgreSQL в Docker с ролями для RLS, подключение агента через MCP (HW5-2)

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 08-03-PLAN.md — миграции, раннер, отдельный прогон тестов БД, выбор автора о готовности (HW5-2, HW5-1)

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 08-04-PLAN.md — API на Postgres: транзакция на запрос, контекст пользователя, STORAGE, безопасные ошибки БД (HW5-4)

**Wave 5** *(blocked on Wave 4 completion)*
- [x] 08-05-PLAN.md — выдача и возврат на Postgres с блокировками строк и тестом гонки (HW5-4)

**Wave 6** *(blocked on Wave 5 completion)*
- [x] 08-06-PLAN.md — CRUD книг и читателей по спеке через TDD (HW5-4)

**Wave 7** *(blocked on Wave 6 completion)*
- [x] 08-07-PLAN.md — вход, выход и сессии на Postgres (HW5-3)

**Wave 8** *(blocked on Wave 7 completion)*
- [x] 08-08-PLAN.md — Row Level Security, негативные тесты доступа, пробы RLS через MCP (HW5-3)

**Wave 9** *(blocked on Wave 8 completion)*
- [x] 08-09-PLAN.md — CORS и проверка Origin, доверие прокси, импорт `data/library.json` в Postgres (HW5-5, HW5-4)

**Wave 10** *(blocked on Wave 9 completion)*
- [x] 08-10-PLAN.md — страница входа `/login/`, e2e на тестовой базе Postgres (HW5-5)

**Wave 11** *(blocked on Wave 10 completion)*
- [x] 08-11-PLAN.md — `/v2/` на живом API с ролями: сессия, «Мои книги», ошибки API (HW5-5)

**Wave 12** *(blocked on Wave 11 completion)*
- [x] 08-12-PLAN.md — AI-черновик карточки книги через DeepSeek с суточной квотой (HW5-AI)

**Wave 13** *(blocked on Wave 12 completion)*
- [x] 08-13-PLAN.md — выкладка на VPS: Postgres в compose, миграции, импорт по выбору автора (HW5-2, HW5-5)

**Wave 14** *(blocked on Wave 13 completion)*
- [x] 08-14-PLAN.md — README «Модуль 5», снимки, отметки в PRD, запись в `docs/memory.md` (HW5-README)

### Phase 9: Production Ready: контур качества и деплой

**Goal:** ДЗ-6 (`docs/homework-6.md`): провести проект через полный контур качества и вывести в production — независимое AI-ревью хотя бы одного PR, security-аудит (OWASP-проверка кода, `npm audit`, секреты), тест-сьют с покрытием error paths и границ, e2e-прогон агентом с браузером по 2–3 ключевым сценариям, CI в GitHub Actions на каждый PR с блокировкой мерджа при падении, деплой на VPS с health check и мониторингом; README «Модуль 6» со ссылкой на прод, снимком зелёного пайплайна и итогами аудита. Фича идёт через полный GSD-цикл: verify — тест-сьют и e2e, ship — PR с мерджем, заблокированным до зелёного CI. Развилки (способ AI-ревью, мониторинг, CD, защита `main`, новые пакеты) согласуются с автором до реализации
**Requirements**: HW6-1..HW6-6 — пункты 1–6 `docs/homework-6.md`; HW6-README — README (прод, пайплайн, аудит); HW6-GSD — критерий оценки (verify и ship с заблокированным мерджем)
**Depends on:** Phase 8
**Plans:** 10/10 plans complete

Plans:
**Wave 1**
- [x] 09-01-PLAN.md — CI `ci.yml` (checks, db, e2e на Postgres service), payload защиты `main`, ship-PR

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 09-02-PLAN.md — `GET /api/health/ready` (select 1, 503 без деталей) и JSON-лог запросов в stdout

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 09-03-PLAN.md — автодеплой `deploy.yml` по SSH со строгим known_hosts, секреты автором, включение защиты `main`

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 09-04-PLAN.md — security-аудит: OWASP A01–A10 агентом, `npm audit`, секреты в истории, заголовки прода, исправления по решению автора

**Wave 5** *(blocked on Wave 4 completion)*
- [x] 09-05-PLAN.md — исправление зависимостей, порог аудита в CI, `@vitest/coverage-v8` и отчёты покрытия «до»

**Wave 6** *(blocked on Wave 5 completion)*
- [x] 09-06-PLAN.md — тесты error paths и границ по отчёту покрытия, гонка на пороге лимита, матрица `docs/test-matrix.md`

**Wave 7** *(blocked on Wave 6 completion)*
- [x] 09-07-PLAN.md — агентный e2e на проде во встроенном браузере: три сценария и протокол

**Wave 8** *(blocked on Wave 7 completion)*
- [x] 09-08-PLAN.md — AI-ревью ship-PR агентом `reviewer` в чистом контексте, исправления Critical и Warning

**Wave 9** *(blocked on Wave 8 completion)*
- [x] 09-09-PLAN.md — verify (check + e2e), README «Модуль 6», снимки зелёного CI и блокировки PR, ответ на ревью

**Wave 10** *(blocked on Wave 9 completion)*
- [x] 09-10-PLAN.md — деплой после мерджа, readiness на проде, UptimeRobot, разбор лога, PR с доказательствами

### Phase 10: Мульти-агентная разработка: команда агентов в worktree

**Goal:** ДЗ-7 (`docs/homework-7.md`), ветка `feat/hw7-multi-agent`: собрать мини dev-team из AI и выполнить две задачи проекта параллельно — оркестратор (главная сессия) и агенты-специалисты `backend` и `frontend` со своими правилами, контекстом и permissions; у каждого свой git worktree и ветка; задачи — продление выдачи по `04-SPEC.md` (домен и API по TDD; кнопка «Продлить» в `/v2/` и e2e), контракт API передаётся handoff-артефактом до кода; результат каждого агента проходит review агентом `reviewer` из модуля 6; фоновая cron-задача с ночной проверкой проекта и отчётом; замер времени и токенов «один агент vs команда»; README «Модуль 7» со схемой команды, артефактами handoff и результатами замера. Развилки (объём продления и пени, способ замера «один агент», локальный или облачный cron, новые пакеты) согласуются с автором до реализации
**Requirements**: HW7-1..HW7-6 — пункты 1–6 `docs/homework-7.md`; HW7-README — README (схема команды, handoff, замер)
**Depends on:** Phase 9
**Plans:** 7/7 plans complete

Plans:

**Wave 1**
- [x] 10-01-PLAN.md — роли команды: hook зоны записи `write-scope` с тестом, агенты `backend`, `frontend`, `reviewer` (Sonnet, maxTurns), ключ worktree, решение автора о зонах
- [x] 10-02-PLAN.md — ночная проверка прода: локальная задача Claude desktop (cron `0 23 * * *`), отчёт в `.local/nightly/`, уведомление при FAIL, Run now

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 10-03-PLAN.md — контракт продления до кода, параллельный запуск backend и frontend в worktree, ревью каждой ветки до 0 Critical и 0 Warning (главная сессия)

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 10-04-PLAN.md — слияние веток, `tests/db/renew.test.ts`, демо-продление, спека API, финиш команды: check и e2e по отдельности (главная сессия)

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 10-05-PLAN.md — базовая линия: один агент general-purpose от того же START_SHA, тот же финиш: ревью до 0/0 и проверки, как у команды; ветка не сливается (главная сессия)

**Wave 5** *(blocked on Wave 4 completion)*
- [x] 10-06-PLAN.md — замер: скрипт `scripts/agent-usage.ts` по JSONL без пакетов, таблица «команда vs один агент» в `docs/hw7-measurement.md`

**Wave 6** *(blocked on Wave 5 completion)*
- [x] 10-07-PLAN.md — README «Модуль 7»: схема команды, handoff, ревью, замер, ночная задача со снимком (нет планового запуска — вариант автора в checkpoint); push и PR по ответу автора
