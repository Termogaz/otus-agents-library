# Защита ветки `main`

Состояние: не включена, включается в 09-03 после «да» автора.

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
