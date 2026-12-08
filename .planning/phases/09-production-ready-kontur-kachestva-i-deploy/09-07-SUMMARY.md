---
phase: 09-production-ready-kontur-kachestva-i-deploy
plan: 7
subsystem: e2e
tags: [agent-e2e, production, built-in-browser, screenshots]

requires:
  - phase: 09-03
    provides: "Работающий прод https://otus-ai.silentharbor.ru/ после деплоя из CI"
provides:
  - "docs/agent-e2e-protocol.md: три сценария на проде, ожидаемое и фактическое по шагам, уборка, итог"
  - "docs/screenshots/hw6-agent-e2e-{login-error,issued,refusal}.png"
affects: [09-09, 09-10]

requirements-completed: [HW6-4]

plan_head_before: d66ece7
plan_head_after: d0ac883

actuals:
  tasks: 3
  commits: 1

tech-stack:
  added: []
  patterns:
    - "Агентный e2e на проде: вход вводит автор, агент читает страницу текстом, снимки делает автор системным инструментом"

key-files:
  created:
    - docs/agent-e2e-protocol.md
    - docs/screenshots/hw6-agent-e2e-login-error.png
    - docs/screenshots/hw6-agent-e2e-issued.png
    - docs/screenshots/hw6-agent-e2e-refusal.png
  modified:
    - docs/memory.md

key-decisions:
  - "Автор: вариант «A» — новые записи «E2E-агент 2026-12-08 23:33», выдача возвращена, книга и читатель остаются на проде (удаление даёт *_HAS_LOAN_HISTORY)"
  - "Пароль и логин на проде вводил только автор (D-17); на снимках нет логина автора и панели сеанса"

coverage:
  - id: D1
    description: "Ошибочный вход"
    requirement: HW6-4
    verification:
      - kind: e2e
        ref: "docs/agent-e2e-protocol.md, сценарий 3: role=alert «Неверный логин или пароль»; hw6-agent-e2e-login-error.png"
        status: pass
  - id: D2
    description: "Выдача и возврат, срок +14 дней"
    requirement: HW6-4
    verification:
      - kind: e2e
        ref: "docs/agent-e2e-protocol.md, сценарии 1 и 2.2: выдана 08.12.2026, вернуть до 22.12.2026, возвращена 08.12.2026, «1 из 1»; hw6-agent-e2e-issued.png"
        status: pass
  - id: D3
    description: "Нет свободных экземпляров при 1 экземпляре"
    requirement: HW6-4
    verification:
      - kind: e2e
        ref: "docs/agent-e2e-protocol.md, сценарий 2.1: role=alert «Нет свободных экземпляров»; hw6-agent-e2e-refusal.png"
        status: pass
---

# Phase 09 Plan 07: агентный e2e на проде Summary

**Три пользовательских сценария пройдены встроенным браузером на https://otus-ai.silentharbor.ru/. Тексты ошибок совпали со спекой дословно, выдача возвращена, протокол и три снимка в git.**

## Performance

- Duration: ~60 min (включая ожидание автора: вход, снимки, выход)
- Tasks: 3
- Files: 5

## Accomplishments

- Страница `/login/` содержит «Вход в библиотеку», поля «Логин» и «Пароль», кнопку «Войти».
- Сценарий 3: логин `e2e-agent-wrong`, сообщение «Неверный логин или пароль».
- Сценарий 1: книга «E2E-агент Книга 2026-12-08 23:33» (1 экземпляр, ISBN `978-0-00-000099-9`) и читатель «E2E-агент Читатель 2026-12-08 23:33»; выдача 08.12.2026, срок 22.12.2026, у книги «0 из 1».
- Сценарий 2: повторная выдача дала «Нет свободных экземпляров»; возврат дал «Возвращена 08.12.2026» и «1 из 1».
- Уборка и итог записаны; автор вышел из учётной записи (вкладка на `/login/`).

## Task Commits

1. `d0ac883` docs: протокол агентного e2e на проде (каркас Task 1, заполнение Task 3, снимки, память)

## Verification

- В протоколе нет `НЕ_ЗАПОЛНЕНО`; у трёх сценариев «Результат: пройден.»
- `npx prettier --check` для протокола и `docs/memory.md` зелёный.
- Коды `BOOK_HAS_LOAN_HISTORY` и `READER_HAS_LOAN_HISTORY` сверены с `docs/api-spec.md`.

## Deviations from Plan

- Каркас протокола (Task 1) не закоммичен отдельно: он вошёл в один коммит с заполненным протоколом.
- ISBN в форме книги обязательный (браузер «Заполните это поле»); указан тестовый ISBN. Багом не считается.
- Снимки сделал автор системным инструментом Windows, агент проверил кадры и скопировал файлы: панель браузера не сохраняет снимки в файл. Снимок выдачи сделан после перезагрузки `/v2/`, без отказа в кадре.

## Issues Encountered

- Клик по ref кнопки «Добавить» не давал результата из-за пустого обязательного ISBN; найдено по снимку.
- Нативные `<select>` формы выдачи не раскрываются кликом в панели; значения выставлены через `form_input`.

## Known Stubs

Нет.

## Threat Flags

Нет.
