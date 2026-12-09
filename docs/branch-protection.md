# Защита ветки `main`

Состояние: включена 2026-12-08 после «да» автора, проверено GET.

Ответ GET `branches/main/protection` после включения:

| Поле                                                            | Значение              |
| --------------------------------------------------------------- | --------------------- |
| `required_status_checks.strict`                                 | `true`                |
| `required_status_checks.checks[].context`                       | `checks`, `db`, `e2e` |
| `enforce_admins.enabled`                                        | `true`                |
| `required_pull_request_reviews.required_approving_review_count` | `0`                   |
| `allow_force_pushes.enabled`                                    | `false`               |
| `allow_deletions.enabled`                                       | `false`               |

Те же три имени стоят в `docs/branch-protection.json` и в job'ах `ci.yml`. Для ship-PR #26 `mergeStateStatus` после включения — `CLEAN`.

## Зачем

В `main` код попадает только через Pull Request (D-07). Мердж разрешён, только когда CI зелёный (D-06). Без защиты GitHub показывает красный CI, но кнопку мерджа не блокирует.

## Состав (`docs/branch-protection.json`)

| Поле                                    | Значение              | Почему                                                                                                                                         |
| --------------------------------------- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `required_status_checks.checks`         | `checks`, `db`, `e2e` | Ровно имена job'ов `ci.yml`. Совпадение проверяет тест `tests/unit/workflows.test.ts`                                                          |
| `required_status_checks.strict`         | `true`                | Ветка PR должна быть свежей относительно `main`: зелёный CI на устаревшей базе не считается                                                    |
| `enforce_admins`                        | `true`                | Правило действует и для владельца репозитория                                                                                                  |
| `required_approving_review_count`       | `0`                   | PR нужен, но одобрение человеком не требуется: автор работает один и иначе не смерджит свой PR. Независимое ревью делает агент reviewer (D-01) |
| `restrictions`                          | `null`                | Ограничений по пользователям нет (личный репозиторий)                                                                                          |
| `allow_force_pushes`, `allow_deletions` | `false`               | Историю `main` нельзя переписать или удалить                                                                                                   |

В `ci.yml` нет фильтров `paths` и `paths-ignore`. Если бы workflow пропускался по путям, обязательные checks не появлялись бы, и PR висел бы в ожидании навсегда.

## Команды

Включение:

```bash
gh api -X PUT repos/Termogaz/otus-agents-library/branches/main/protection --input docs/branch-protection.json
```

Проверка:

```bash
gh api repos/Termogaz/otus-agents-library/branches/main/protection
```

Снятие:

```bash
gh api -X DELETE repos/Termogaz/otus-agents-library/branches/main/protection
```

## Автодеплой

`.github/workflows/deploy.yml` запускается на push в `main` и вручную (`workflow_dispatch`, доступен только когда workflow лежит в ветке по умолчанию). Поэтому первый настоящий деплой случится после мерджа ship-PR, а не раньше. Защита `main` гарантирует, что в `main` попадают только PR с зелёным CI: деплой не обгоняет проверки.

Деплой ходит на VPS по SSH под пользователем `root` (решение автора: проект учебный). Принятый риск: утечка секрета `DEPLOY_SSH_KEY` даёт root на сервере. Смягчение: отдельный ключ `library_deploy` с префиксом `restrict` в `authorized_keys`, `StrictHostKeyChecking=yes` и ключ хоста только из секрета `DEPLOY_KNOWN_HOSTS`. Секреты `DEPLOY_HOST`, `DEPLOY_KNOWN_HOSTS`, `DEPLOY_PATH`, `DEPLOY_SSH_KEY`, `DEPLOY_USER` лежат в Environment `production`, куда пускают только ветку `main`; job `deploy` указывает `environment: production`, на уровне репозитория этих секретов нет (ревью PR #26).

## Откат деплоя

1. В новой ветке `fix/<кратко>` выполнить `git revert -m 1 <коммит мерджа>`.
2. Открыть PR в `main`, дождаться зелёного CI (`checks`, `db`, `e2e`) и смерджить.
3. Тот же автодеплой выкатит прошлую версию и проверит `/api/health/ready`.

Миграции не откатываются: они идемпотентны и только добавляют, поэтому прошлый код работает на новой схеме.
