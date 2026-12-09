# Security-аудит приложения (ДЗ-6, пункт 2)

Отдельный документ про код и конфигурацию приложения. Защита среды агента (hooks, права на чтение
секретов) описана в [`docs/security-checklist.md`](security-checklist.md) и сюда не входит.

## Метод

- **Дата и коммит:** 2026-12-08, HEAD `49bc4eb` ветки `feat/hw6-production`.
- **OWASP Top 10 2021:** агент `reviewer` (только чтение, отдельный контекст, hook `reviewer-readonly`)
  прошёл `src/`, `docker-compose.yml`, `Dockerfile`, `docker/nginx.conf`, `docker/postgres/init-roles.sh`,
  `db/migrations/`, `.github/workflows/`. Файлы окружения и секретов не открывались. Кандидаты из
  исследования фазы давались как стартовые точки, вердикты агент выносил по коду.
- **Зависимости, секреты, заголовки** снимал агент сессии: `npm audit`, `git grep` по дереву и истории,
  `curl -I` по проду. Сырой вывод лежит в `.local/audit/` (вне git).
- **Уровни:** Critical и High ставятся только при реалистичном сценарии эксплуатации на проде.

## OWASP Top 10 2021

### A01 Broken Access Control

- **Проверено:** `access(...)` на каждом маршруте данных (`src/server/app.ts:158-312`), 401 без контекста
  при включённом входе (`app.ts:89-96`), `requireRole` и `accessGuard` (`src/server/auth/auth.ts:203-217`),
  FORCE RLS на books, readers, loans, users, ai_usage (`db/migrations/003-rls.sql:24-62`,
  `004-ai-usage.sql:12-18`), контекст через `set_config(..., true)` на транзакцию
  (`src/server/postgres/postgres-storage.ts:16-20`), IDOR по `readerId` отсекает RLS (`tests/db/rls.test.ts`),
  CORS только по списку (`src/server/cors.ts:6-25`), `safeNext` без открытого перенаправления
  (`src/client-v2/api/live-client.ts:72-81`), без Postgres в production сервер не стартует (`src/server/config.ts:84-90`).
- **Вердикт:** нет находок.
- **Принятый риск:** RLS опирается на настройки сессии, которые выставляет сам процесс API. Кто получил
  доступ к базе под `library_api`, может выставить роль библиотекаря. RLS страхует от ошибки в маршруте,
  но не от взлома процесса API.

### A02 Cryptographic Failures

- **Проверено:** scrypt N=2^15 с солью 16 байт и `timingSafeEqual` (`src/server/auth/password.ts:14-52`),
  токен сессии 32 байта, в базе только sha256 (`auth.ts:162-168`, `db/migrations/002-auth.sql:17-23`),
  cookie `httpOnly`, `sameSite: lax`, `secure` от `TRUST_PROXY=1` (`auth.ts:219-220`, `docker-compose.yml:18`),
  пароли в compose только из переменных с `:?` и без значений в репозитории.
- **Вердикт:** принятый риск.
- **Находки:**
  - **Low A02-1.** Нет HSTS: Caddy по умолчанию его не ставит, Caddyfile вне репозитория. На проде
    заголовка нет (раздел «Заголовки прода»). Исправление — строка `header Strict-Transport-Security` в Caddyfile на VPS.
  - **Low A02-2.** Cookie без префикса `__Host-` (`auth.ts:12,219`). Защита в глубину от перезаписи cookie
    с поддомена. Затрагивает e2e и storageState.

### A03 Injection

- **Проверено:** все значения в SQL передаются параметрами `$n`, в текст запроса попадают только константы
  (`src/server/postgres/postgres-repository.ts:53-146`, `auth.ts:66-126`, `ai-quota.ts:21-27`), имя таблицы
  миграций проверяется регуляркой (`migrate.ts:10,36`), zod на всех телах и параметрах с длиной 1..500 и
  без NUL (`app.ts:47-62`, `input-limits.ts:5-19`), лишние ключи отбрасываются, лог пишется через
  `JSON.stringify` (`request-log.ts:21-33`). В клиенте нет `dangerouslySetInnerHTML`, `innerHTML`, `eval`.
- **Вердикт:** нет находок.

### A04 Insecure Design

- **Проверено:** лимитер входа резервирует попытку до scrypt (`src/server/auth/login-limiter.ts:26-72`,
  `auth.ts:237`), лимит nginx 10 в минуту (`docker/nginx.conf:4,36-44`), атомарная суточная квота AI
  (`ai-quota.ts:20-29`), ограничения вызова модели (`src/server/ai/book-draft.ts:11,77,126-131`), выдача и
  возврат с `for update` (`app.ts:272-312`).
- **Вердикт:** находка.
- **Находки:**
  - **Low A04-1.** Лимит nginx на вход обходится путём: `location = /api/auth/login` точный и чувствителен
    к регистру, а Express принимает `/api/auth/login/` и `/API/AUTH/LOGIN`. Остаётся лимит Express.
    Исправление: `location ~* ^/api/auth/login/?$` или строгая маршрутизация Express.
  - **Low A04-2.** При переполнении таблицы лимитера (10 000 записей) новые входы получают 429
    (`login-limiter.ts:47,93-103`). Нужно порядка 1700 адресов за 15 минут.

### A05 Security Misconfiguration

- **Проверено:** web только на `127.0.0.1:8080`, Postgres наружу не публикуется (`docker-compose.yml:41-59`),
  api под пользователем `node` (`Dockerfile:22`), `nosniff` в каждом location со своим `add_header`
  (`docker/nginx.conf:12,55,62`), `real_ip` только от частных сетей (`nginx.conf:18-22`), клиенту уходит только
  код ошибки (`app.ts:330-358`, `pg-errors.ts:17-36`), роли Postgres `nosuperuser nobypassrls`
  (`docker/postgres/init-roles.sh:12-23`).
- **Вердикт:** находка.
- **Находки:**
  - **Low A05-1.** Express отдаёт `X-Powered-By: Express` (`app.ts:109`), nginx показывает версию в `Server`
    (`server_tokens` не выключен, `nginx.conf:6`). Подтверждено на проде.
  - **Low A05-2.** Нет `Content-Security-Policy`, `X-Frame-Options` / `frame-ancestors` и `Referrer-Policy`
    (`nginx.conf:12,54-55,61-62`). Подтверждено на проде.

### A06 Vulnerable and Outdated Components

- **Проверено:** раздел «Зависимости (npm audit)» ниже; `shadcn` (CLI) в `dependencies` (`package.json:39`)
  не импортируется в `src/`; `npm ci --omit=dev` в `Dockerfile:16` кладёт в образ api все `dependencies`,
  включая клиентские и CLI; `cn@^0.5.2` в `src/client-v2/lib/utils.ts:1` вместо обычной для shadcn пары
  clsx и tailwind-merge (выбор фазы 7, стоит подтвердить).
- **Вердикт:** находка.
- **Находки:**
  - **High по npm audit:** `body-parser` 2.3.0, см. таблицу. **Critical по npm audit:** `cross-spawn` 7.0.6,
    достижим только на Windows.
  - **Low A06-1.** Лишние пакеты в рантайм-образе api (CLI `shadcn` с деревом зависимостей).

### A07 Identification and Authentication Failures

- **Проверено:** логин `[a-z0-9._-]{3,64}`, пароль 12..128 (`auth.ts:130-137`), для неизвестного логина тот же
  scrypt на `DUMMY_HASH` и тот же ответ 401 `INVALID_CREDENTIALS` (`auth.ts:241-250`, `password.ts:57-58`),
  новый токен при каждом входе, выход удаляет сессию, роль читается на каждом запросе
  (`002-auth.sql:66-76`), пароль в CLI через stdin, Origin-проверка на POST, PATCH, DELETE (`origin-check.ts:18-27`).
- **Вердикт:** находка.
- **Находки:**
  - **Low A07-1** (Medium при IPv6). Лимит попыток привязан к паре логин+адрес и к адресу
    (`login-limiter.ts:138-145`), счётчика по логину независимо от адреса нет. IPv6-адрес берётся целиком,
    поэтому подсеть /64 даёт свежий бюджет на каждый адрес. У домена нет AAAA-записи (проверено 2026-12-08),
    поэтому уровень Low. Исправление: сводить IPv6 к /64 и добавить мягкий счётчик по логину.
  - **Low A07-2.** Нет смены пароля и отзыва всех сессий (известный пробел 08-13). Обход: удалить
    пользователя и создать заново.

### A08 Software and Data Integrity Failures

- **Проверено:** sha256 миграций с отказом при изменении применённой и advisory lock (`migrate.ts:24-26,41,62-65`),
  CI на `pull_request` с `contents: read` (`ci.yml:6-14`), деплой со строгим ключом хоста, секретами через env,
  удалением ключа в `always()` и `git pull --ff-only` только с `main` (`deploy.yml`), `npm ci` по lockfile.
- **Вердикт:** находка.
- **Находки:**
  - **Low A08-1.** Actions подключены по тегу, а не по SHA (`ci.yml`, `deploy.yml`).
  - **Low A08-2.** У deploy-job нет `environment:` с ограничением на `main`: секреты `DEPLOY_*` доступны
    workflow из любой ветки участника с правом записи. Автор один.
  - **Low A08-3.** Базовые образы не закреплены по digest (`Dockerfile:4,11,26`, `docker-compose.yml:51`).

### A09 Security Logging and Monitoring Failures

- **Проверено:** JSON-лог по белому списку полей без cookie, тел, IP и query (`request-log.ts:13-37`),
  лог первым middleware (`app.ts:111`), errorCode для 401 `INVALID_CREDENTIALS`, 429 `TOO_MANY_ATTEMPTS`,
  403 `FORBIDDEN` и `ORIGIN_NOT_ALLOWED`. 429 от nginx остаётся в логе nginx.
- **Вердикт:** находка.
- **Находки:**
  - **Low A09-1.** В логе API нет пользователя: нельзя установить, кто из библиотекарей удалил запись.
    Исправление: `userId` из контекста запроса в `request-log.ts`.

### A10 Server-Side Request Forgery

- **Проверено:** единственный исходящий запрос — к константному `https://api.deepseek.com/chat/completions`
  (`src/server/ai/book-draft.ts:8,64`), пользовательский текст только в теле, модель из окружения сервера,
  таймаут 15 с (`book-draft.ts:77`). Других исходящих запросов в `src/server` нет.
- **Вердикт:** нет находок.

## Зависимости (npm audit)

`npm audit --omit=dev`: 6 уязвимостей (1 critical, 1 high, 4 moderate), выход 1. `npm audit` по всему
дереву: 14 (1 critical, 1 high, 12 moderate).

### Prod

| Пакет            | Версия | Уровень  | Advisory                                                      | Путь                                 | Достижимость на Linux-VPS                              | Исправление    |
| ---------------- | ------ | -------- | ------------------------------------------------------------- | ------------------------------------ | ------------------------------------------------------ | -------------- |
| body-parser      | 2.3.0  | high     | GHSA-27r3-jxmh-p828 (DoS: байты после сжатого тела)           | express → body-parser                | Да: `express.json()` в api                             | 2.4.0 (semver) |
| cross-spawn      | 7.0.6  | critical | GHSA-ghv9-86vm-4v8m, GHSA-m6qr-m48x-3xhh, GHSA-w3gc-668g-rf8f | shadcn → execa; eslint (dev)         | Нет: только Windows, `shadcn` в рантайме не вызывается | 7.1.2 (semver) |
| minimatch        | 10.2.6 | moderate | GHSA-g3hv-75wg-m249, GHSA-c859-jr93-m5j4                      | shadcn → ts-morph → @ts-morph/common | Нет: только CLI `shadcn`                               | 11.0.12        |
| @ts-morph/common | 0.27.0 | moderate | через minimatch                                               | shadcn → ts-morph                    | Нет                                                    | 0.29.1         |
| ts-morph         | 26.0.0 | moderate | через @ts-morph/common                                        | shadcn                               | Нет                                                    | 28.0.0         |
| shadcn           | 4.23.0 | moderate | через ts-morph                                                | прямая                               | Нет: в `src/` не импортируется                         | 4.24.1         |

### Dev (сверх prod)

| Пакет                                                  | Версия  | Уровень  | Путь                    | Исправление |
| ------------------------------------------------------ | ------- | -------- | ----------------------- | ----------- |
| eslint                                                 | 10.13.0 | moderate | прямая, через minimatch | 10.16.0     |
| @eslint/config-array                                   | 0.23.5  | moderate | eslint → minimatch      | 0.23.7      |
| typescript-eslint и `@typescript-eslint/*` (6 пакетов) | 8.71.2  | moderate | прямая, через minimatch | 8.75.0      |

### Пробный список исправлений

`npm audit fix --dry-run` (без `--force`) поднимает все уязвимые пакеты в пределах semver: 67 изменений
в lockfile, в том числе `body-parser` 2.4.0, `cross-spawn` 7.1.2, `minimatch` 11.0.12, `shadcn` 4.24.1,
`eslint` 10.16.0, `typescript-eslint` 8.75.0. После пробного прогона `package.json` и `package-lock.json`
не изменились. Отдельно предлагается перенести `shadcn` в `devDependencies` с точной версией: он не нужен
в рантайме и тянет в образ api дерево CLI. Изменения применяются только после согласия автора (09-05).

## Секреты

- По рабочему дереву и по всей истории (`git rev-list --all`, 293 коммита) — `git grep` по шаблонам
  закрытых ключей PEM, токенов GitHub (`ghp_`, `github_pat_`), ключей AWS (`AKIA`) и `sk-…`: совпадений нет.
- Список всех путей в истории (405) проверен по именам файлов окружения, ключей и `known_hosts`: найдены
  только `.claude/hooks/lib/secret-names.ts` и `tests/unit/secret-names.test.ts` — код проверки имён, не секреты.
- Итог: секретов в git нет, ротация не нужна. Сами файлы окружения при проверке не открывались.

## Заголовки прода

`curl -sSI` 2026-12-08 по `/`, `/api/health`, `/v2/` (cookie не снимались, их и нет на этих адресах):

| Заголовок                   | `/`                     | `/api/health`           | `/v2/`                  | A05                |
| --------------------------- | ----------------------- | ----------------------- | ----------------------- | ------------------ |
| `X-Powered-By`              | нет                     | `Express`               | нет                     | раскрывает стек    |
| `Server`                    | `Caddy`, `nginx/1.31.9` | `Caddy`, `nginx/1.31.9` | `Caddy`, `nginx/1.31.9` | версия nginx видна |
| `X-Content-Type-Options`    | `nosniff`               | `nosniff`               | `nosniff`               | есть               |
| `X-Frame-Options`           | нет                     | нет                     | нет                     | нет                |
| `Referrer-Policy`           | нет                     | нет                     | нет                     | нет                |
| `Strict-Transport-Security` | нет                     | нет                     | нет                     | нет (Caddy)        |
| `Content-Security-Policy`   | нет                     | нет                     | нет                     | нет                |

## Решения автора

Ответ автора 2026-12-08 (09-04 Task 2), дословно:

- Пакеты: «A: fix + shadcn в dev (Recommended)», то есть `npm audit fix` без `--force` и перенос `shadcn`
  в `devDependencies` с точной версией. Применяется в 09-05.
- Находки: исправить «A05: заголовки (рекоменд.)» — убрать `X-Powered-By` и версию nginx
  (`server_tokens off`), добавить CSP, `frame-ancestors` / `X-Frame-Options` и `Referrer-Policy` в nginx.
- Остальные находки (A02-1, A02-2, A04-1, A04-2, A06-1, A07-1, A07-2, A08-1, A08-2, A08-3, A09-1) автор
  не отметил к исправлению: принятый риск для учебного проекта с одним автором и одним библиотекарем.
  A06-1 закрывается заодно с переносом `shadcn` в 09-05.

## Исправления

| Находка                             | Исправление                                                                                                                                                                          | Тест (падал до правки)                                                       | Коммит    |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- | --------- |
| A05-1 `X-Powered-By: Express`       | `app.disable('x-powered-by')` в `src/server/app.ts`                                                                                                                                  | `tests/unit/security-headers.test.ts` (2 теста)                              | `dae5d0e` |
| A05-1 версия nginx в `Server`       | `server_tokens off;` в `docker/nginx.conf`                                                                                                                                           | `nginx-config` › hides the nginx version                                     | `24fa923` |
| A05-2 нет CSP, XFO, Referrer-Policy | `Content-Security-Policy`, `X-Frame-Options DENY`, `Referrer-Policy strict-origin-when-cross-origin` на уровне server и в `/assets/` и `/` (там свои `add_header`, наследования нет) | `nginx-config` › adds frame and referrer protection wherever it adds headers | `24fa923` |

CSP: `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com;
font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; object-src 'none';
frame-ancestors 'none'; base-uri 'self'; form-action 'self'`. В собранных HTML встроенных скриптов нет,
поэтому `script-src 'self'` без исключений. Для стилей оставлен `'unsafe-inline'`: Radix (через
`react-style-singleton`) вставляет `<style>` при блокировке прокрутки, а запрет сломал бы диалоги.
Проверено в браузере на `dist/client` с этой политикой: `/`, `/v2/`, `/login/`, `/prototype/` рендерятся,
шрифт IBM Plex Sans загружается, нарушений CSP в консоли нет, а вставленный встроенный скрипт блокируется
(`script-src-elem`). На проде заголовки появятся после мерджа и автодеплоя.

Принятый риск по решению автора: A02-1, A02-2, A04-1, A04-2, A07-1, A07-2, A08-1, A08-2, A08-3, A09-1.
A06: обновление пакетов и перенос `shadcn` — 09-05, см. «После исправления».

## После исправления

Коммит b9243d6 (09-05, вариант A): `npm audit fix` без `--force`, затем `shadcn` перенесён в
`devDependencies` с точной версией 4.24.1. Повторный аудит на том же дереве:

| Проверка                                  | Итог                           |
| ----------------------------------------- | ------------------------------ |
| `npm audit --omit=dev --audit-level=high` | found 0 vulnerabilities, код 0 |
| `npm audit` (prod и dev, информационно)   | found 0 vulnerabilities        |

Сборка клиента, `tsc -p tsconfig.server.json` и unit-тесты после обновления зелёные (кроме известного
красного теста hook `format-and-lint`, вне фазы). A06-1 закрыт: CLI `shadcn` больше не ставится в
рантайм-образ (`npm ci --omit=dev`).

Чтобы уязвимости prod не вернулись незаметно, в job `checks` добавлен блокирующий шаг
«Аудит prod-зависимостей» (`npm audit --audit-level=high --omit=dev`, без `continue-on-error`). Dev-пакеты
в образ не попадают, их аудит информационный и запускается вручную.

## Сводка

| Категория                     | Вердикт                                 | Critical | High | Medium | Low | Статус                        |
| ----------------------------- | --------------------------------------- | -------- | ---- | ------ | --- | ----------------------------- |
| A01 Broken Access Control     | нет находок (принятый риск: RLS на GUC) | 0        | 0    | 0      | 0   | закрыто                       |
| A02 Cryptographic Failures    | принятый риск                           | 0        | 0    | 0      | 2   | принятый риск (автор)         |
| A03 Injection                 | нет находок                             | 0        | 0    | 0      | 0   | закрыто                       |
| A04 Insecure Design           | находка                                 | 0        | 0    | 0      | 2   | принятый риск (автор)         |
| A05 Security Misconfiguration | находка                                 | 0        | 0    | 0      | 2   | исправлено (dae5d0e, 24fa923) |
| A06 Vulnerable Components     | находка (npm audit)                     | 1        | 1    | 0      | 1   | исправлено (b9243d6)          |
| A07 Auth Failures             | находка                                 | 0        | 0    | 0      | 2   | принятый риск (автор)         |
| A08 Integrity Failures        | находка                                 | 0        | 0    | 0      | 3   | принятый риск (автор)         |
| A09 Logging/Monitoring        | находка                                 | 0        | 0    | 0      | 1   | принятый риск (автор)         |
| A10 SSRF                      | нет находок                             | 0        | 0    | 0      | 0   | закрыто                       |

Critical и High в коде приложения не найдены. Оба пункта Critical и High — уязвимости зависимостей из
`npm audit`, они закрыты обновлением пакетов в 09-05 (b9243d6).
