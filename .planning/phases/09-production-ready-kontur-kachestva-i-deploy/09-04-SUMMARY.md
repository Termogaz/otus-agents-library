---
phase: 09-production-ready-kontur-kachestva-i-deploy
plan: 4
subsystem: security
tags: [owasp, npm-audit, csp, nginx, express, secrets]

requires:
  - phase: 09-03
    provides: "Прод на VPS за Caddy и nginx, автодеплой после мерджа"
provides:
  - "docs/security-audit.md: OWASP A01–A10, npm audit prod/dev, секреты, заголовки прода, решения автора, исправления, сводка"
  - "Согласованный автором список изменений пакетов для 09-05 (вариант A)"
  - "Express без X-Powered-By; nginx с server_tokens off, CSP, X-Frame-Options, Referrer-Policy"
affects: [09-05, 09-08, 09-09, 09-10]

requirements-completed: [HW6-2]

plan_head_before: 49bc4eb
plan_head_after: b4651b3

actuals:
  tasks: 3
  commits: 4

tech-stack:
  added: []
  patterns:
    - "Заголовки защиты повторяются в каждом location со своими add_header (наследования из server нет)"

key-files:
  created:
    - docs/security-audit.md
    - tests/unit/security-headers.test.ts
  modified:
    - src/server/app.ts
    - docker/nginx.conf
    - tests/unit/nginx-config.test.ts
    - docs/memory.md

key-decisions:
  - "Автор (Open Question 3): пакеты — вариант A, npm audit fix без --force и shadcn в devDependencies с точной версией, применяется в 09-05"
  - "Автор: исправить только A05 (X-Powered-By, server_tokens, CSP, XFO, Referrer-Policy); A02-1, A02-2, A04-1, A04-2, A07-1, A07-2, A08-1..3, A09-1 — принятый риск"
  - "CSP с style-src 'unsafe-inline' (Radix вставляет <style>), script-src 'self' без исключений; в плане CSP рекомендовался как риск, автор выбрал исправить"
  - "A07-1 понижен с Medium до Low: у домена нет AAAA-записи"

coverage:
  - id: D1
    description: "Аудит OWASP A01–A10 агентом reviewer на чтение, npm audit, секреты по дереву и истории, заголовки прода — в одном документе со сводкой"
    requirement: HW6-2
    verification:
      - kind: other
        ref: "grep ^### A01..A10 и ^## Сводка в docs/security-audit.md; prettier --check; package.json и package-lock.json не изменены"
        status: pass
    human_judgment: true
  - id: D2
    description: "Express не отдаёт X-Powered-By"
    requirement: HW6-2
    verification:
      - kind: unit
        ref: "tests/unit/security-headers.test.ts (2 теста, красные до правки: .local/red-09-04-x-powered-by.txt)"
        status: pass
    human_judgment: false
  - id: D3
    description: "nginx: server_tokens off, CSP, X-Frame-Options DENY, Referrer-Policy в server, /assets/ и /"
    requirement: HW6-2
    verification:
      - kind: unit
        ref: "tests/unit/nginx-config.test.ts (2 новых теста, красные до правки: .local/red-09-04-nginx-headers.txt)"
        status: pass
      - kind: other
        ref: "dist/client за статическим сервером с той же CSP во встроенном браузере: 4 входа рендерятся, шрифт грузится, нарушений нет, встроенный скрипт блокируется"
        status: pass
    human_judgment: false

duration: ~60min
completed: 2026-12-08
status: complete
---

# Phase 09 Plan 04: security-аудит OWASP и зависимостей Summary

**`docs/security-audit.md` с OWASP A01–A10, npm audit и проверкой секретов; по решению автора закрыт A05: без X-Powered-By и версии nginx, с CSP, X-Frame-Options и Referrer-Policy**

## Performance

- **Duration:** ~60 min
- **Completed:** 2026-12-08
- **Tasks:** 3
- **Files:** 6 (2 созданы, 4 изменены)

## Accomplishments

- Агент `reviewer` прошёл OWASP A01–A10: 0 Critical, 0 High, 0 Medium, 13 Low в коде и конфигурации. Critical (`cross-spawn`, только Windows) и High (`body-parser`, DoS) есть только в зависимостях.
- `npm audit --omit=dev`: 6 уязвимостей; по всему дереву — 14. Пробный `npm audit fix` без `--force` всё закрывает в пределах semver, lockfile при этом не менялся.
- Секретов в рабочем дереве и в 293 коммитах нет. Файлы окружения не открывались.
- Заголовки прода сняты `curl -I` и сверены с A05.
- Решения автора записаны дословно. Исправления по TDD: `dae5d0e` (X-Powered-By) и `24fa923` (nginx). Раздел «Исправления» и сводка обновлены в `b4651b3`.

## Task Commits

1. **Task 1: аудит** — `e6c7a75` (docs)
2. **Task 2: решения автора** — без отдельного коммита, записаны в `b4651b3`
3. **Task 3: исправления** — `dae5d0e`, `24fa923` (fix), `b4651b3` (docs)

## Verification

- `npx vitest run tests/unit/security-headers.test.ts tests/unit/nginx-config.test.ts tests/unit/health.test.ts`: 8 passed.
- `npm run typecheck`, `npm run lint`, `npm run format:check` зелёные. `npm test`: 778 из 779, красный только известный `format-and-lint.test.ts > formats edited file in place with exit code 0`.
- `npm run test:db` локально не запускался: Docker не был запущен. Покрывает CI job `db`.

## Deviations from Plan

**1. Объём Task 3 шире плана по решению автора.** В плане CSP рекомендовался как принятый риск, а `server_tokens off` не входил в объём. Автор выбрал «A05: заголовки» целиком. В `nginx-config.test.ts` стало 5 тестов вместо 4: второй новый тест — `hides the nginx version`. Тест заголовков проверяет ещё и CSP.

**2. CSP проверен без Docker.** Демон Docker не был запущен, поэтому образ web не собирался. `dist/client` отдавался статическим сервером из scratchpad с CSP, взятым из `docker/nginx.conf`, страницы проверялись во встроенном браузере. На проде заголовки появятся после мерджа и автодеплоя (09-10).

**3. Без `gh pr checks --watch`.** Опрос CI в этой сессии запрещён: CI проверяется разовым чтением `gh pr checks 26`.

## Issues Encountered

- Hook `format-and-lint` на Windows падает с ENOENT (известно): Prettier и ESLint запускались вручную.

## Known Stubs

Нет.

## Threat Flags

Нет. T-09-19 и T-09-20 закрыты тестами. T-09-18 не затронут: изменений зависимостей в плане нет, они уходят в 09-05.

## Next Phase Readiness

09-05 применяет вариант A: `npm audit fix` без `--force` и перенос `shadcn` в `devDependencies` с точной версией.

## Self-Check: PASSED

- Файлы `docs/security-audit.md`, `tests/unit/security-headers.test.ts` существуют.
- Коммиты `e6c7a75`, `dae5d0e`, `24fa923`, `b4651b3` в ветке `feat/hw6-production`.
