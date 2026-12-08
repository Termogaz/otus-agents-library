# API Coverage — фаза 9

> No external API integration: фаза не интегрирует новый внешний API или SDK в приложение — `gh api` используется как разовая CLI-команда администрирования, монитор UptimeRobot автор настраивает в его интерфейсе.

| capability | decision | reason |
|---|---|---|
| github-branch-protection (`gh api`) | OPT-OUT | not needed as integration: разовая CLI-команда администрирования (09-01, 09-03, D-06), payload в `docs/branch-protection.json`; приложение GitHub API не вызывает |
| github-pr-review (`gh pr review`, `gh pr comment`) | OPT-OUT | not needed as integration: CLI-публикация ревью и ответа после «да» автора (09-08, 09-09, D-03) |
| uptimerobot-monitor | OPT-OUT | not needed as integration: внешний сервис опрашивает `GET /api/health/ready`; аккаунт, монитор и страницу статуса заводит автор в интерфейсе (09-10, D-09); API UptimeRobot не используется |
