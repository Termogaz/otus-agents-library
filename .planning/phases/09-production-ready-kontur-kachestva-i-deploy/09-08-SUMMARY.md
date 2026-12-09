---
phase: 09-production-ready-kontur-kachestva-i-deploy
plan: 8
subsystem: review
tags: [ai-review, reviewer, ci, deploy, github-environment]

requires:
  - phase: 09-07
    provides: "PR #26 со всеми коммитами 09-01..09-07, head 7b20642"
provides:
  - "AI-ревью PR #26 опубликовано: https://github.com/Termogaz/otus-agents-library/pull/26#pullrequestreview-6249278567"
  - ".local/review/pr-26-reply.md: таблица находка → решение → SHA или причина (публикует 09-09)"
  - "deploy.yml: environment: production; ci.yml: npm run build и tsc сервера в job checks"
affects: [09-09, 09-10]

requirements-completed: [HW6-1]

plan_head_before: 7b20642
plan_head_after: b6e6fd5

actuals:
  tasks: 3
  commits: 4

tech-stack:
  added: []
  patterns:
    - "AI-ревью PR: read-only агент reviewer по diff на зафиксированном head SHA, отчёт публикуется только после «да» автора"

key-files:
  created:
    - .planning/phases/09-production-ready-kontur-kachestva-i-deploy/09-08-SUMMARY.md
  modified:
    - .github/workflows/deploy.yml
    - .github/workflows/ci.yml
    - tests/unit/workflows.test.ts
    - tests/unit/api-boundaries.test.ts
    - docs/memory.md

key-decisions:
  - "Автор: публикация вариантом «A» (gh pr review --comment), решения по находкам приняты целиком"
  - "Warning 1: environment: production у job deploy; Environment с правилом «только main» и перенос секретов DEPLOY_* делает автор; command= в authorized_keys — принятый риск"
  - "Warning 2: npm run build и npx tsc -p tsconfig.server.json --noEmit в checks; docker build в CI не добавлен (долго)"
  - "Info: исправлено только имя теста (api-boundaries); остальные девять отклонены с причиной в pr-26-reply.md"
---

# 09-08: AI-ревью PR #26

## Итог

Агент `reviewer` (только чтение) проверил diff PR #26 на коммите `7b206420a0ef74ab177cf3e4d986faa801bd61ba`: Critical — нет, Warning — 2, Info — 10. Ревью не изменило рабочее дерево (`status-before.txt` = `status-after.txt`). Автор выбрал публикацию «A» и принял предложенные решения.

| Коммит | Что |
| --- | --- |
| 8690a8a | `fix: деплой в Environment production (ревью PR #26)` |
| 1d373ca | `fix: сборка клиента и сервера в job checks (ревью PR #26)` |
| 0751c20 | `test: имена тестов отказа модели без HTTP (ревью PR #26)` |
| b6e6fd5 | `docs: журнал — AI-ревью PR` |

Красные прогоны: `.local/red-09-08-deploy-environment.txt`, `.local/red-09-08-ci-build.txt`.

## Проверка

- `npm run check`: typecheck, lint, format:check зелёные; `npm test` 795/796 — красный только известный `format-and-lint.test.ts` на Windows (принятое отклонение), поэтому цепочка не дошла до `test:db`.
- `npm run test:db` отдельно: 113 passed.
- `npm run build` и `npx tsc -p tsconfig.server.json --noEmit` локально проходят.
- Ветка запушена; CI на новом head не опрашивался.

## Отклонения

- Переименование теста закоммичено с типом `test:`, а не `fix:`: меняется только имя теста.
- Info 8 касался одного теста; переименованы два соседних с той же неточностью («answers 502» без HTTP).
- Для переименования красного прогона нет: поведение и проверки не менялись.

## Автору

Создать в GitHub Environment `production`, ограничить его веткой `main` и перенести туда секреты `DEPLOY_*`. До этого деплой работает: GitHub создаст окружение без правил, секреты репозитория остаются доступны.
