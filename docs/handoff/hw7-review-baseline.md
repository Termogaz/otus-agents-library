# Ревью базовой линии ДЗ-7

Ревьюер — агент `reviewer` (только чтение), промпт тот же, что у ревью веток команды: контракт, AGENTS.md, разделы
Critical, Warning, Info, «Подтверждено по контракту», строка итога. Ответ сохранён оркестратором без правок по смыслу
(сокращена только разметка списков).

## Раунд 1 (SHA 91b3166f2f89334f54b2ae3fbf3639516562eb8b)

Диапазон `d9c5b1d..91b3166`, worktree `agent-a53f8e98a496c8208`. Прочитан полный diff кода, документов и
unit-тестов, а также `tests/e2e/v2-renew.spec.ts` и `tests/db/renew.test.ts` целиком. Тесты ревьюер не запускал
(белый список hook); числа `npm test` из отчёта (23 красных) он не проверял — оркестратор прогнал unit в worktree:
23 failed (известные), 1014 passed.

**Critical**
Нет.

**Warning**
Нет.

**Info**

1. `src/client-v2/prototype/main.tsx`: добавлен `describeError={liveErrorMessage}` — вне контракта, но описан в
   отчёте с причиной (иначе отказы продления в прототипе показывались бы как «Ошибка сервера»). В прототипе теперь
   действуют и остальные тексты `LIVE_MESSAGES`; для прочих кодов `liveErrorMessage` откатывается к `errorMessage`,
   регрессии не видно. Стоит прогнать e2e прототипа.
2. В отчёте `docs/handoff/hw7-baseline-report.md` нет раздела «Расхождения с контрактом», хотя контракт его требует:
   не отмечены правка прототипа и то, что агент сделал работу оркестратора (демо через доменную `renewLoan`,
   `tests/db/renew.test.ts`, `docs/api-spec.md`, `docs/architecture.md`). Для одиночной базовой линии ожидаемо.
3. Раздел «Коммиты» отчёта даёт SHA без времени и без заголовка последнего коммита (91b3166); расхождений с `git log` нет.
4. `src/client-v2/features/LoansSection.tsx`: у строки «продлена N из 2» лишний класс `mt-1` сверх `block text-sm
tabular-nums` контракта; `tabular-nums` наследуется от ячейки.
5. Нет unit-тестов на `renewLoan` и тексты `LOAN_OVERDUE`/`RENEWAL_LIMIT_REACHED` в `tests/unit/live-client.test.ts`;
   контракт их прямо не требует, тексты проверяет e2e.
6. `tests/db/renew.test.ts`: ожидание блокировок на `setImmediate` с дедлайном 5 с — тот же приём, что в тесте гонки
   08-05; замечаний нет.

**Подтверждено по контракту**

- Домен: `renewalCount`, `maxRenewals`, коды, `DEFAULT_LOAN_POLICY {3, 14, 2}`, порядок проверок (закрыта →
  просрочена строго `now > dueAt` → лимит), срок от `dueAt`, без мутации, без I/O и `new Date()`; тесты покрывают
  14/28 дней, третье продление, границу `now == dueAt` и +1 мс, пары кодов, неизменяемость.
- API: `POST /api/loans/:id/renew` с `access('librarian')`, `getLoan(id, {forUpdate: true})`, 404 и три 409;
  `tests/unit/api-renew.test.ts`.
- Хранилища: миграция `005-renewals.sql`, файлы 001–004 не менялись; Postgres-репозиторий, импорт, JSON-схема с
  `default(0)`; `tests/db/renew.test.ts` — default, check, маршрут, 404, три 409, гонка, импорт.
- UI: `renewLoan` в `live-client`, кнопка «Продлить» после «Вернуть», общий `useBusy`, «продлена N из 2», тексты по
  контракту, `src/client/api.ts` не тронут, домен импортируется только в `demo/`.
- E2E `tests/e2e/v2-renew.spec.ts`: локаторы по роли и тексту, без пауз.
- AGENTS.md: нет `.skip`/`.only`, `eslint-disable`, `@ts-ignore`, `any`; тесты только дополнены `renewalCount: 0` и
  порогом 21; новых пакетов и файлов окружения в diff нет; комментарии и тексты UI на русском; коммиты без атрибуции.

Итог: Critical 0, Warning 0, Info 6

## Раунд 2 (SHA ffa7a64190df23bb89ef6d8276f327ee92aa4b33)

Ревью дельты `91b3166..ffa7a64` после красного e2e на 91b3166 (13 failed: 12 сценариев `prototype.spec.ts` —
прототип импортировал `../api/live-client`, а тест прерывает запросы по маске `**/api/**`; `v2-session.spec.ts:36` —
после «Выйти» URL `/login/?next=%2Fv2%2F`). Агент вынес тексты в `src/client-v2/renew-messages.ts`, добавил
`sessionNavigation`/`markLeaving` и тесты `prototype-imports.test.ts`, два теста в `live-client.test.ts`.

**Critical**
Нет.

**Warning**

1. `src/client-v2/v2/main.tsx:22-29`, `src/client-v2/api/live-client.ts:98-113`: правка падения (2) выведена из
   чтения кода, гонка в браузере не воспроизведена; подтвердить может только прогон `tests/e2e/v2-session.spec.ts`
   целиком, включая `redirects an anonymous visitor to the login page`.

**Info**

1. Падение (1) устранено по коду: в графе `/prototype/` нет значимых импортов из `api/`; `renew-messages.ts` вне
   `api/`; `prototype-imports.test.ts` разумен как защита.
2. В прототипе `describeError` теперь `renewErrorMessage` (два кода плюс `errorMessage`); демо отдаёт только коды
   домена — разницы на практике нет.
3. `/v2/` не ломается: `LIVE_MESSAGES` получает тексты через `...RENEW_MESSAGES`, редирект при истёкшей сессии
   работает, флаг `leaving` не сбрасывается — допустимо.
4. AGENTS.md соблюдены; отчёт агента совпадает с дельтой, расхождения раскрыты.

Итог: Critical 0, Warning 1, Info 4

## Раунд 3 (SHA ffa7a64190df23bb89ef6d8276f327ee92aa4b33)

Тот же SHA, новых коммитов нет. Доказательство по Warning раунда 2: оркестратор прогнал на ffa7a64
`npm run test:e2e -- tests/e2e/v2-session.spec.ts tests/e2e/prototype.spec.ts` — 17 passed, 0 failed
(`.local/hw7/baseline-e2e-diag.txt`).

**Critical**
Нет.

**Warning**
Нет. Предупреждение раунда 2 снято: прогон подтверждает, что `sessionNavigation`/`markLeaving` устраняет гонку с 401
после «Выйти», а вынос текстов возвращает отрисовку `/prototype/`.

**Info**

1. Полный e2e ещё не прогнан — запланирован после ревью.
2. `describeError` прототипа — `renewErrorMessage`; разницы на практике нет.
3. Флаг `leaving` не сбрасывается — допустимо.
4. AGENTS.md соблюдены; красный тест до `sessionNavigation` по истории коммитов не проверялся.
5. Отчёт агента совпадает с дельтой; «гонку не воспроизводил» теперь подтверждено прогоном.

Итог: Critical 0, Warning 0, Info 5
