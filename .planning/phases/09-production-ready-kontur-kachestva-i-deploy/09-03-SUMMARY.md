---
phase: 09-production-ready-kontur-kachestva-i-deploy
plan: 3
subsystem: infra
tags: [github-actions, deploy, ssh, branch-protection, docker-compose]

requires:
  - phase: 09-01
    provides: "CI job'ы checks, db, e2e, ship-PR #26, payload защиты main"
  - phase: 09-02
    provides: "GET /api/health/ready как цель проверки деплоя"
provides:
  - "deploy.yml: автодеплой на VPS по SSH на push в main и вручную, проверка readiness"
  - "Включённая и проверенная GET защита main (checks, db, e2e, strict, enforce_admins)"
  - "restart: unless-stopped для postgres, api, web в docker-compose.yml"
  - "Путь отката деплоя в docs/branch-protection.md"
affects: [09-09, 09-10]

requirements-completed: [HW6-5, HW6-6]

plan_head_before: 47f010d0091cd7ad77d30decdf72d8e1cd3c7744
plan_head_after: 5d98b62240988d415b007d23a39bd61c02e441e7

actuals:
  tokens: 14000
  tasks: 3
  commits: 2

tech-stack:
  added: []
  patterns:
    - "Секреты деплоя только через env job'а, в тексте run не подставляются"
    - "Скрипт на VPS идёт по stdin в ssh ... bash -s, ключ хоста строго из секрета"

key-files:
  created:
    - .github/workflows/deploy.yml
    - tests/unit/compose-config.test.ts
  modified:
    - tests/unit/workflows.test.ts
    - docker-compose.yml
    - docs/branch-protection.md
    - docs/memory.md

key-decisions:
  - "Пользователь деплоя root (решение автора, проект тестовый); принятый риск: утечка DEPLOY_SSH_KEY даёт root на VPS; смягчение: отдельный ключ library_deploy с restrict, StrictHostKeyChecking=yes, known_hosts из секрета"
  - "Миграции идут до перезапуска api новым кодом; откат деплоя через git revert -m 1 и PR"
  - "Защита main включена с 0 обязательных одобрений, enforce_admins и strict (автор: «Да, включить», 2026-12-08)"
  - "У postgres, api, web в compose restart: unless-stopped, у tools без политики"

patterns-established:
  - "Применённое состояние защиты main сверяется GET с docs/branch-protection.json"

coverage:
  - id: D1
    description: "deploy.yml: триггеры push в main и workflow_dispatch без pull_request, concurrency deploy без отмены, строгий ключ хоста, секреты через env, порядок ff-only → миграции → up, readiness с повторами, права contents: read"
    requirement: HW6-6
    verification:
      - kind: unit
        ref: "tests/unit/workflows.test.ts#deploy.yml"
        status: pass
    human_judgment: false
  - id: D2
    description: "Защита main включена и подтверждена GET: strict, checks/db/e2e, enforce_admins, 0 одобрений, без force push и удаления"
    requirement: HW6-5
    verification:
      - kind: other
        ref: "gh api repos/Termogaz/otus-agents-library/branches/main/protection (GET): strict=true, checks=[checks, db, e2e], enforce_admins=true, approvals=0, allow_force_pushes=false, allow_deletions=false"
        status: pass
      - kind: unit
        ref: "tests/unit/workflows.test.ts (имена checks сверены с job'ами ci.yml)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Прод переживает перезагрузку VPS: restart: unless-stopped у postgres, api, web"
    requirement: HW6-6
    verification:
      - kind: unit
        ref: "tests/unit/compose-config.test.ts"
        status: pass
    human_judgment: false
  - id: D4
    description: "VPS и пять секретов DEPLOY_* подготовлены автором, строгий ssh этим ключом работает"
    requirement: HW6-6
    verification:
      - kind: other
        ref: "gh secret list (только имена): DEPLOY_HOST, DEPLOY_KNOWN_HOSTS, DEPLOY_PATH, DEPLOY_SSH_KEY, DEPLOY_USER; строгий ssh показал postgres и api healthy, web на 127.0.0.1:8080"
        status: pass
    human_judgment: true

duration: ~40min
completed: 2026-12-08
status: complete
---

# Phase 09 Plan 03: автодеплой на VPS и защита main Summary

**deploy.yml с SSH-деплоем по строгому ключу хоста и проверкой `/api/health/ready`, защита `main` включена и подтверждена GET, прод получил restart policy после сбоя при перезагрузке VPS**

## Performance

- **Duration:** ~40 min (без ожидания автора на VPS)
- **Completed:** 2026-12-08
- **Tasks:** 3
- **Files:** 6 (2 созданы, 4 изменены)

## Accomplishments

- `.github/workflows/deploy.yml`: триггеры `push` в `main` и `workflow_dispatch`, `concurrency: deploy` с `cancel-in-progress: false`, `permissions: contents: read`. Секреты `DEPLOY_*` приходят только через `env` job'а. SSH с `IdentitiesOnly=yes` и `StrictHostKeyChecking=yes`, known_hosts пишется из секрета, сканирования ключа в workflow нет. Сценарий на VPS: проверка ветки `main`, `git pull --ff-only`, сборка, postgres, миграции через `tools`, `up -d --build --wait`. Затем `curl --fail --retry 10 --retry-all-errors` на `/api/health/ready`, ключ удаляется шагом `if: always()`. 7 новых тестов в `tests/unit/workflows.test.ts`.
- Task 2 выполнил автор: клон на VPS на `main`, отдельный ключ `library_deploy` с префиксом `restrict`, пять секретов, строгий ssh без запроса пароля, ответ «Да, включить» на защиту.
- Защита `main` включена `gh api -X PUT ... --input docs/branch-protection.json`, GET: `strict=true`, checks `checks`, `db`, `e2e`, `enforce_admins=true`, 0 одобрений, force push и удаление запрещены. `mergeStateStatus` ship-PR #26 — `CLEAN`.
- `docs/branch-protection.md`: применённое состояние, раздел «Автодеплой» с принятым риском root, раздел «Откат деплоя» (`git revert -m 1` через PR).
- Прод: на VPS у compose не было restart policy, после перезагрузки сервера `/api/health` отвечал 502. Добавлен `restart: unless-stopped` для postgres, api, web.

## Task Commits

1. **Task 1: deploy.yml с проверками в тесте (tracer)** - `af277a2` (feat)
2. **Task 2: подготовка VPS и секретов автором (checkpoint human-action)** - без коммита
3. **Task 3: включение защиты main и запись состояния** - PUT выполнен основной сессией без коммита; docs-коммит `docs(09-03): защита main включена, SUMMARY` (хеш в итоговом ответе и в `git log`)

Дополнительно: `5d98b62` fix(09-03) — перезапуск сервисов compose после перезагрузки VPS (основная сессия).

## Verification

- `npx vitest run tests/unit/workflows.test.ts` и `tests/unit/compose-config.test.ts` зелёные.
- `npm test`: единственный красный — известный `format-and-lint.test.ts > formats edited file in place with exit code 0`.
- GET защиты совпал с `docs/branch-protection.json` и job'ами `ci.yml`.
- `gh secret list` (только имена): `DEPLOY_HOST`, `DEPLOY_KNOWN_HOSTS`, `DEPLOY_PATH`, `DEPLOY_SSH_KEY`, `DEPLOY_USER`.
- Прод до мерджа проверен только на чтение: после ручного `docker compose up -d --wait` на VPS `/api/health` отвечает ok. `/api/health/ready` на проде появится после первого деплоя (09-10).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] `-T` и `< /dev/null` для `docker compose run` внутри `bash -s`.** Found during: Task 1. при сценарии на stdin `docker compose run` прочитал бы остаток сценария. Fix: флаг `-T` и перенаправление `< /dev/null`. Files: `.github/workflows/deploy.yml`. Commit: `af277a2`.

**2. [Rule 1 - Bug] У compose нет restart policy.** Found during: Task 2 (прод отвечал 502 после перезагрузки VPS). Fix: `restart: unless-stopped` у postgres, api, web (у `tools` нет), тест `tests/unit/compose-config.test.ts` (2 теста). Commit: `5d98b62` (основная сессия).

### Отклонения по ходу checkpoint'а

**3. Пользователь деплоя root вместо отдельного.** Автор отклонил рекомендацию (отдельный пользователь `deploy` в группе docker): «проект тестовый». Риск и смягчение записаны в `docs/branch-protection.md` и в key-decisions.

**4. `ssh-keyscan` на Windows не сработал** (`choose_kex: unsupported KEX method sntrup761x25519-sha512@openssh.com`). Строку known_hosts собрали из `/etc/ssh/ssh_host_ed25519_key.pub` на VPS по доверенной ssh-сессии, отпечатки сверены. Записано в ловушки `docs/memory.md`.

**5. Включение защиты выполнено основной сессией, не исполнителем.** `gh api -X PUT` и GET сделал оркестратор после «да» автора. Исполнитель повторно прочитал GET и сверил поля.

**6. Не выполнено в рамках исполнителя:** push docs-коммита и `gh pr checks --watch` (по указанию оркестратора пушит основная сессия). Критерий «`gh pr checks 26` — checks, db, e2e pass после push» остаётся за основной сессией.

**Total deviations:** 2 auto-fixed, 3 по ходу checkpoint'а, 1 не выполнено по указанию оркестратора. **Impact:** план выполнен, первый реальный запуск deploy.yml ждёт мерджа ship-PR.

## Issues Encountered

- Hook `format-and-lint` на Windows падает с `spawnSync ... ENOENT` (известно, вне фазы): Prettier запускался вручную через `npx`.
- `gh secret set` вне каталога репозитория ставит секрет не туда: использовать `-R Termogaz/otus-agents-library`.

## Known Stubs

Нет.

## Threat Flags

Нет: новых поверхностей сверх `<threat_model>`. Принятый риск T-09-12 усилен выбором root (см. key-decisions), смягчение: `restrict`, отдельный ключ, строгий ключ хоста.

## Next Phase Readiness

09-04 (аудит безопасности) может начинаться. Деплой не запускался: `deploy.yml` попадёт в `main` финальным мерджем ship-PR (09-10), тогда же проверится и readiness на проде.

## Self-Check: PASSED

- Файлы `.github/workflows/deploy.yml`, `tests/unit/compose-config.test.ts`, `docs/branch-protection.md` существуют.
- Коммиты `af277a2` и `5d98b62` в ветке `feat/hw6-production` (`rev-list --count` от `47f010d` = 2 на момент записи SUMMARY).
