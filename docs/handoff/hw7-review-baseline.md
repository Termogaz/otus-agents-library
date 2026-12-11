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
