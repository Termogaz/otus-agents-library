# Ревью ветки frontend ДЗ-7

Ревьюер — агент `reviewer` (только чтение). Ответ ревьюера сохранён оркестратором без правок по смыслу.

## Раунд 1 (SHA 4d78fe52135e96d66a9f99cb4a500ca1f5611ca8)

Ревью frontend-агента ДЗ-7 (диапазон d9c5b1d..4d78fe5). Критичных расхождений с контрактом и UI-SPEC нет.

Ограничение: тесты `live-client`, `loan-view`, `demo-api` и `client-v2-layers` я не запустил. Hook `reviewer-readonly` блокирует и `cd ... && npx vitest`, и `npx vitest --root`. Цифры из отчёта агента (`23 failed | 1000 passed`, 23 красных теста — ровно известные) я не проверял. Статический разбор кода ошибок не показал. Слои сохранены: `demo-api.ts` берёт из `live-client` только тип (`import type`), домен импортируется лишь в `demo/`. Прогоните эту четвёрку тестов в worktree сами.

Critical

- Нет.

Warning

- Нет. Проверено и соответствует:
  - `src/client/api.ts` не менялся, в diff его нет.
  - Тексты `LOAN_OVERDUE` и `RENEWAL_LIMIT_REACHED` в `src/client-v2/api/live-client.ts` (~120) дословно совпадают с контрактом и UI-SPEC. Итог «Продлено: «…», Имя. Новый срок: ДД.ММ.ГГГГ» (`src/client-v2/App.tsx` 133-147) тоже. Срок берётся через `readDueAt`, без срока часть опускается.
  - Итог идёт через `run('renew', …)`. `OutcomePlace` дополнен `'renew'`. Итог рендерится над таблицей с `takeFocus` (`src/client-v2/features/LoansSection.tsx` ~147).
  - «Продлить» (`outline`, `sm`) стоит после «Вернуть» в `flex flex-wrap gap-2`. Блокирует кнопки один `useBusy` на строку. Данными клиента кнопка не блокируется. У возвращённой выдачи кнопок нет.
  - Строка «продлена N из 2»: `<span class="mt-1 block text-sm tabular-nums">`, показывается при N≥1, `MAX_RENEWALS = 2` с комментарием «только для показа».
  - `V2Api`, `readRenewalCount`, заглушка `ApiError('INTERNAL_ERROR')` в демо и `guardSession({ ...api, renewLoan }, toLogin)` в `src/client-v2/v2/main.tsx` соответствуют контракту.
  - Тесты не ослаблены: только добавления, `.skip`, `.only` и `eslint-disable` нет. Тексты и комментарии на русском, имена тестов на английском.
  - Зона записи соблюдена: `src/client-v2/`, `tests/e2e/`, нужные `tests/unit/`, отчёт. Файлы backend не тронуты.
  - `tests/e2e/v2-renew.spec.ts` следует `.claude/rules/e2e.md`: локаторы по роли и тексту, web-first ожидания, без `waitForTimeout` и CSS/XPath, имена тестов на английском. Сценарии совпадают с контрактом, просрочка подменена через `page.route` и `stubLists`.

Info

- `tests/unit/live-client.test.ts` (~66-70): проверка `toHaveBeenCalledWith('/api/loans/l%2F1/renew', { method: 'POST', headers: undefined, body: undefined })` привязана к внутренней форме вызова `call`. Любое изменение `call` (например, заголовок) сломает тест. Можно сверять только URL и `method`.
- `tests/e2e/v2-renew.spec.ts` 39-45 (`formatDue`): новый срок считается как `dueAt + N*24ч` в локальной зоне Node. Совпадёт с UI, только если сервер прибавляет дни тоже в миллисекундах (UTC), и зона Node и браузера одна. На границе перехода на летнее время возможен сбой. Для 14 дней вне даты перевода часов это безопасно.
- `src/client-v2/features/LoansSection.tsx` ~194-198: `readRenewalCount(loan)` вызывается дважды в одном условии и тексте. Можно вынести в переменную.
- `src/client-v2/App.tsx` 134-137: если выдачи нет в `loans`, итог получится «Продлено: «», ». Это поведение скопировано с `returnLoan` и не регрессия.
- Отчёт `docs/handoff/hw7-frontend-report.md`: честно указывает, что рендер кнопки, строки «продлена N из 2» и итога покрыт только непрогнанным e2e и тестами помощников. Расхождение «`LoanView` не меняется» зафиксировано корректно и замечанием не является.
- В отчёте коммиты перечислены неполно: SHA отчётного коммита не указан («следующим коммитом»). Контракт просит SHA и заголовок каждого коммита.

Итог: Critical 0, Warning 0, Info 5
