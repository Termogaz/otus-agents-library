---
phase: 09-production-ready-kontur-kachestva-i-deploy
plan: 10
subsystem: docs
tags: [deploy, health, monitoring, uptimerobot, logs]

requires:
  - phase: 09-09
    provides: "README модуля 6, слитый ship-PR #26"
provides:
  - "Прогон deploy #1 на коммите мерджа 31d346b: https://github.com/Termogaz/otus-agents-library/actions/runs/48352750539"
  - "README «Выкладка и мониторинг»: health с прода, заголовки, монитор UptimeRobot (923a7d7, a1ac78f)"
  - "docs/log-analysis.md — разбор лога api с прода"
  - "Страница статуса https://stats.uptimerobot.com/UKCi9uP3gR"
  - "PR #27 feat/hw6-deploy-evidence → main, слит автором (c6e0c20)"
affects: [phase-09-verification]

requirements-completed: [HW6-6, HW6-README, HW6-GSD]

plan_head_before: 577e952
plan_head_after: a1ac78f

actuals:
  tasks: 3
  commits: 2

key-files:
  created:
    - .planning/phases/09-production-ready-kontur-kachestva-i-deploy/09-10-SUMMARY.md
    - docs/log-analysis.md
    - docs/screenshots/hw6-deploy-run.png
    - docs/screenshots/hw6-uptimerobot.png
  modified:
    - README.md
    - docs/memory.md

key-decisions:
  - "Монитор UptimeRobot на /api/health/ready, а не на главную: главную отдаёт nginx и без api; URL подтверждён автором по настройкам страницы статуса"
  - "Действия по логу (оповещение о 5xx, logging max-size) отложены с причиной в docs/log-analysis.md"
  - "Отдельная ветка feat/hw6-deploy-evidence от origin/main после мерджа PR #26; SUMMARY 09-09 перенесён cherry-pick"
---

# 09-10: деплой из main, health, мониторинг и лог

## Итог

| Коммит  | Что                                                       |
| ------- | --------------------------------------------------------- |
| 923a7d7 | `docs: README — прогон деплоя и readiness на проде`       |
| a1ac78f | `docs: мониторинг и разбор лога api с прода`              |
| c6e0c20 | мердж PR #27 (сделал автор)                               |

## Проверка

- **Деплой (D-10):** push мерджа PR #26 в `main` запустил deploy #1 (48352750539) на `31d346b`: Success, 9 мин 38 с, шаг readiness внутри. Снимок — `docs/screenshots/hw6-deploy-run.png`.
- **Health (D-08):** `curl -fsS …/api/health/ready` и `…/api/health` → `{"status":"ok"}` (`.local/deploy-09-10/ready.json`, `live.json`).
- **Заголовки:** CSP с `script-src 'self'`, `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `Referrer-Policy`, `nosniff`; `X-Powered-By` нет (`.local/deploy-09-10/headers-*.txt`).
- **Аноним:** `GET /api/books` → 401, `GET /api/does-not-exist` → 404 (16:54:46Z); в логе api те же запросы в 16:54:48Z.
- **Мониторинг:** UptimeRobot, readiness раз в 5 минут, оповещение на почту; страница статуса открыта встроенным браузером — operational, 100%.
- **Лог:** 4 строки за 2 часа, 0 ошибок 5xx; grep `cookie|authorization|token|password` и query-строки — 0 совпадений.
- **Ship:** PR #27 до CI BLOCKED (checks, db, e2e в очереди), после зелёного CI на `a1ac78f` — CLEAN; мердж сделал автор.
- Все относительные ссылки раздела «Модуль 6» README существуют; есть `actions/runs/` и ссылка на uptimerobot.

## Отклонения

- `docker compose logs` автор сначала запускал вне каталога проекта («no configuration file provided»); повтор из каталога `DEPLOY_PATH` прошёл.
- Снимки сделал автор и прислал в чат: встроенный браузер их не сохраняет.
- Auto-fix для PR #27 не включён: вызов отклонил классификатор auto mode; CI проверен разово после сообщения автора.
- Мердж PR #27 запустил deploy #2 (48358847289) на `c6e0c20`; на момент записи он ещё шёл, код приложения в нём не менялся.
