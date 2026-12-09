---
phase: 09-production-ready-kontur-kachestva-i-deploy
plan: 5
subsystem: quality
tags: [npm-audit, ci, coverage, vitest, shadcn]

requires:
  - phase: 09-04
    provides: "Security-аудит и согласованный автором вариант A по пакетам"
provides:
  - "Prod и dev без уязвимостей по npm audit; shadcn в devDependencies 4.24.1"
  - "Блокирующий шаг CI «Аудит prod-зависимостей» (npm audit --audit-level=high --omit=dev)"
  - "Отчёт покрытия Vitest: npm run coverage и npm run coverage:db, без порога"
affects: [09-08, 09-09]

requirements-completed: [HW6-2, HW6-3]

plan_head_before: c840321
plan_head_after: 30681d8

actuals:
  tasks: 3
  commits: 3

tech-stack:
  added:
    - "@vitest/coverage-v8 5.0.5 (dev, точная версия, согласовано автором)"
  patterns:
    - "Покрытие считается только по src/domain и src/server; отчёт db в coverage/db"

key-files:
  created: []
  modified:
    - package.json
    - package-lock.json
    - .github/workflows/ci.yml
    - tests/unit/workflows.test.ts
    - docs/security-audit.md
    - vite.config.ts
    - vitest.db.config.ts
    - docs/memory.md

key-decisions:
  - "Вариант A автора: npm audit fix без --force, shadcn перенесён в devDependencies с точной версией"
  - "Автор согласовал @vitest/coverage-v8@5.0.5 на чекпоинте Task 2"
  - "reportOnFailure: true — отчёт пишется при известном красном тесте hook на Windows, код выхода не меняется"

coverage:
  - id: D1
    description: "npm audit prod без high и critical, A06 закрыт"
    requirement: HW6-2
    verification:
      - kind: other
        ref: "npm audit --omit=dev --audit-level=high: found 0 vulnerabilities, код 0; npm audit (все): 0"
        status: pass
  - id: D2
    description: "Блокирующий шаг аудита в job checks"
    requirement: HW6-2
    verification:
      - kind: unit
        ref: "tests/unit/workflows.test.ts «runs prod npm audit with high threshold in checks job» (красный: .local/red-09-05-audit.txt), 18 passed"
        status: pass
  - id: D3
    description: "Отчёт покрытия unit и db, цифры «до»"
    requirement: HW6-3
    verification:
      - kind: other
        ref: ".local/coverage-unit.txt, .local/coverage-db.txt; coverage/coverage-summary.json, coverage/db/coverage-summary.json"
        status: pass
---

# Phase 09 Plan 05: зависимости, аудит в CI и покрытие Summary

**Уязвимые зависимости обновлены по варианту A, в CI добавлен блокирующий аудит prod, подключён отчёт покрытия Vitest.**

## Performance

- Duration: ~50 min (с ожиданием ответа автора и запуска Docker)
- Tasks: 3 (один чекпоинт)
- Files: 8

## Accomplishments

- `npm audit fix` без `--force`, `shadcn` 4.24.1 в devDependencies: prod и dev — 0 уязвимостей.
- Job `checks` запускает `npm audit --audit-level=high --omit=dev` после unit-тестов, без `continue-on-error`.
- `docs/security-audit.md`: раздел «После исправления», A06 — исправлено (b9243d6).
- `@vitest/coverage-v8@5.0.5`, скрипты `coverage` и `coverage:db`, провайдер v8, отчёты text, html, json-summary.

### Покрытие «до» (строки / ветви)

| Слой            | unit (780 тестов)    | db (112 тестов)      |
| --------------- | -------------------- | -------------------- |
| domain          | 100% / 100%          | 100% / 100%          |
| server          | 91.4% / 86.2%        | 65.8% / 46.6%        |
| server/ai       | 100% / 90.3%         | 70.0% / 45.2%        |
| server/auth     | 64.2% / 55.8%        | 90.2% / 79.8%        |
| server/postgres | 21.0% / 43.6%        | 95.8% / 81.8%        |
| server/cli      | 0% / 0%              | 0% / 0%              |
| Итого           | 68.06% / 68.2%       | 72.4% / 59.22%       |

Наборы дополняют друг друга: unit закрывает JSON-режим и HTTP-слой, db — Postgres и вход. `server/cli`
(migrate, import, create-user) запускается дочерним процессом, v8 его не видит.

## Task Commits

1. `b9243d6` fix: исправить уязвимые зависимости по npm audit
2. `dcaf2de` ci: порог npm audit по prod-зависимостям
3. `30681d8` chore: отчёт покрытия Vitest для unit и db

## Verification

- `npm run build`, `npx tsc -p tsconfig.server.json --noEmit`, `npm run typecheck`, `npm run lint`, `npm run format:check` — зелёные.
- `npm test`: 779/780, красный только известный тест hook `format-and-lint` (принятое отклонение).
- `npm run coverage:db`: 12 файлов, 112 passed, код 0.

## Deviations from Plan

- В настройку покрытия добавлен `reportOnFailure: true`: без него Vitest не пишет отчёт при упавшем тесте, а на Windows известный тест hook красный всегда. Код выхода прогона не меняется, порога нет.
- Первый прогон `coverage:db` дал пустой отчёт: Docker Desktop не был запущен в Windows (база поднята в WSL-копии). После запуска Docker Desktop автором — зелёный прогон.

## Issues Encountered

- Hook format-and-lint падает с ENOENT на каждой правке; Prettier и ESLint запускались вручную.

## Known Stubs

Нет.

## Threat Flags

Нет новых: аудит в CI работает без секретов.

## Next Phase Readiness

Волна 6 (09-06) может начинаться.

## Self-Check: PASSED
