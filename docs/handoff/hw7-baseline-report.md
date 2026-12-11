# Отчёт базовой линии ДЗ-7: один агент

## Сделано

Всё продление выдачи по `docs/handoff/hw7-renew-contract.md` одним агентом, в одном worktree от `d9c5b1d`.

- Домен: `src/domain/types.ts` (`renewalCount`, `maxRenewals`, коды `LOAN_OVERDUE`, `RENEWAL_LIMIT_REACHED`),
  `src/domain/loans.ts` (`renewLoan`, `renewalCount: 0` у новой выдачи).
- API: `src/server/app.ts` (`POST /api/loans/:id/renew`, роль `librarian`).
- Хранилища: `src/server/json-file-repository.ts` (поле с `default(0)`), `src/server/postgres/postgres-repository.ts`,
  `src/server/postgres/import-json.ts`, `db/migrations/005-renewals.sql`.
- UI `/v2/`: `src/client-v2/App.tsx`, `features/LoansSection.tsx`, `components/StatusMessage.tsx`, `api/live-client.ts`,
  `loan-view.ts`, `v2/main.tsx`; демо `demo/demo-api.ts` продлевает доменной `renewLoan`;
  `prototype/main.tsx` берёт тексты ошибок из `liveErrorMessage`, иначе отказы продления в прототипе
  показывались бы как «Ошибка сервера».
- Тесты: `tests/unit/loans.test.ts`, `api-renew.test.ts` (новый), `json-file-repository.test.ts`, `loan-view.test.ts`,
  `demo-api.test.ts`, `api-spec.test.ts` (порог 21), `api.test.ts`, `catalog.test.ts` (поле `renewalCount` в данных);
  `tests/db/renew.test.ts` и `tests/e2e/v2-renew.spec.ts` не запускались.
- Документы: `docs/api-spec.md` (маршрут, коды, поле), `docs/architecture.md` (колонка `renewal_count`).

Коммиты:

- `d186a2b` feat: продление выдачи в домене, API и хранилищах
- `dae5511` feat: кнопка «Продлить» в /v2/, демо, тесты и документация продления
- отчёт — последний коммит ветки.

## Проверки

- `npm run typecheck` — без ошибок.
- `npm run lint` — без замечаний.
- `npm run format:check` — `All matched files use Prettier code style!`.
- `npm test` — `Test Files  6 failed | 38 passed (44)`, `Tests  23 failed | 1014 passed (1037)`. Красные ровно
  23 известных: 19 запусков hook в пяти файлах и 4 `write-scope hook script`.

## Токены и время

Токены агент не видит. Время по коммитам: первый в 16:04, второй в 16:27 (+03:00).

## Вопросы

Нет. Два существующих теста пришлось дополнить полем `renewalCount: 0` (`api.test.ts`, `loans.test.ts` для
`checkoutBook`): ответы по контракту его содержат. Тесты не удалялись и не ослаблялись.

## Исправления после проверок

E2E на 91b3166 дал 13 красных из 93. Причины и исправления (e2e агент не запускал, причины найдены чтением кода и открытием страницы на отдельном Vite):

1. `tests/e2e/prototype.spec.ts`, 12 тестов. Причина: моя правка `src/client-v2/prototype/main.tsx` подключила `../api/live-client`. Тест прерывает все запросы по маске `**/api/**`, а адрес модуля `/src/client-v2/api/live-client.ts` под неё подходит, поэтому модуль не загружался и страница не отрисовывалась. Исправление: тексты отказов продления вынесены в `src/client-v2/renew-messages.ts` (вне каталога `api/`), прототип берёт `renewErrorMessage` оттуда, `live-client.ts` подмешивает ту же карту. Защита: `tests/unit/prototype-imports.test.ts` проверяет, что в графе импортов прототипа нет модулей из каталога `api/` (красный на старой правке показан временной мутацией). Страница прототипа после исправления открыта в браузере, таблица «Выдачи» и кнопки «Продлить» на месте.
2. `tests/e2e/v2-session.spec.ts:36`. Причина: после «Выйти» ещё летевший запрос (первичная загрузка списков) получал 401, `guardSession` вызывал `toLogin` и подменял `/login/` адресом `/login/?next=%2Fv2%2F`. Гонка существовала и раньше, но проявилась на моей ветке. Исправление: `sessionNavigation` в `live-client.ts`; `leave` в `v2/main.tsx` сначала вызывает `markLeaving`, после чего `toLogin` ничего не делает. Два unit-теста в `tests/unit/live-client.test.ts`. Гонку в браузере я не воспроизводил, это вывод по коду: если тест останется красным, причина в другом.

Проверки после исправлений: typecheck, lint, format:check чисты; `npm test` — 23 failed (те же известные), 1017 passed.

## Расхождения с контрактом

- Правка `src/client-v2/prototype/main.tsx` (подключение `describeError` для отказов продления) вышла за контракт; ревью отметило это. Теперь она сведена к импорту из нового `src/client-v2/renew-messages.ts`.
- Новый файл `renew-messages.ts` и функция `sessionNavigation` в `live-client.ts` в контракте не названы.
- Я сам написал `tests/db/renew.test.ts` и `tests/e2e/v2-renew.spec.ts` (по заданию, но без запуска) и правил `docs/api-spec.md` и `docs/architecture.md`: часть этого в команде делал оркестратор. Базовая линия поэтому включает работу оркестратора.
