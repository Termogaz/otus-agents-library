# Ревью ветки backend ДЗ-7

Ревьюер — агент `reviewer` (только чтение). Ответ ревьюера сохранён оркестратором без правок по смыслу.

## Раунд 1 (SHA f9c5fdf999c01ac1d1785e8341b75a0e82cd59f1)

Ревью backend-агента ДЗ-7. Критичных и серьёзных замечаний нет. Тесты я не запускал: Bash ревьюера пропускает только белый список, `npx vitest run` в него не входит. Цифру отчёта backend (`23 failed | 1011 passed`) я не перепроверял. Вывод основан на чтении diff и файлов worktree.

**Critical**
Нет.

**Warning**
Нет.

**Info**

1. `C:\MY\projects2\library\tests\unit\api-renew.test.ts`, строки 53–62 и 117–121. Граница `now == dueAt` проверена на API и в домене. Контракт просит «первое продление при `now = D` даёт срок `D+14`». Доменный тест `loans.test.ts` (около строки 186) берёт `now` раньше `due`, а срок от `dueAt`, не от `now`, проверен отдельным тестом. Покрытие достаточное.
2. `C:\MY\projects2\library\tests\unit\api-renew.test.ts`. Нет API-теста на 409 при одновременно закрытой и просроченной выдаче. Порядок отказов покрыт доменными тестами в `loans.test.ts` (около строк 215–225). Тесты 401/403 контракт отдаёт оркестратору.
3. `C:\MY\projects2\library\docs\handoff\hw7-backend-report.md`, раздел «Расхождения». Правки `tests/unit/api.test.ts` и `tests/unit/catalog.test.ts` в контракте не названы, но лежат в зоне backend (`tests/unit/`). Отчёт их честно перечисляет, HITL не требуется.

**Подтверждено по контракту**

- Домен (`src/domain/loans.ts`, строки 73–101):
  - порядок проверок: закрыта, `isOverdue`, лимит;
  - срок считается от `loan.dueAt`;
  - аргумент не мутируется;
  - `now` приходит параметром;
  - коды заданы типом `LoanErrorCode`;
  - `DEFAULT_LOAN_POLICY` и `renewalCount: 0` в `checkoutBook` соответствуют контракту.
- Маршрут (`src/server/app.ts`, строки 317–331):
  - повторяет `/return`: `access('librarian')`, `parse(idParams, ...)`, всё внутри одной `storage.run`;
  - `getLoan(id, { forUpdate: true })` на месте;
  - 404 `LOAN_NOT_FOUND`, 409 с кодом домена, `saveLoan`;
  - бизнес-правило в маршруте не дублируется.
- JSON (`src/server/json-file-repository.ts`, строка 40):
  - `z.number().int().min(0).default(0)`, `STORAGE_VERSION` не менялся;
  - тест на старый файл без поля есть (`json-file-repository.test.ts`, строки 135–163), поле сохраняется после продления;
  - дополнительно есть тест на отрицательное значение.
- Postgres:
  - миграция `005-renewals.sql` совпадает с контрактом, русский комментарий с фразой «Применённый файл менять нельзя», файлы 001–004 не тронуты;
  - `LOAN_COLUMNS`, `toLoan` и upsert `saveLoan` обновлены;
  - `import-json.ts` переносит `renewal_count`.
- Зона записи соблюдена: изменения только в `src/domain`, `src/server`, `db/migrations`, `tests/unit` и отчёте. Новых зависимостей, `any`, `.skip`, `eslint-disable` нет.
- TDD: отчёт фиксирует красный прогон `loans.test.ts` (10 failed) до кода. Порядок коммитов по истории я не проверял.

**Правки существующих тестов: не ослаблены**

- `tests/unit/api.test.ts`, строка 133: в ожидаемое тело `POST /api/loans` добавлено `renewalCount: 0`. Ожидание стало строже и соответствует контракту.
- `tests/unit/catalog.test.ts`, строка 19: в фабрику `loan` добавлено обязательное поле `renewalCount: 0`, только ради typecheck. Ни одно утверждение не удалено и не смягчено.

Итог: Critical 0, Warning 0, Info 3
