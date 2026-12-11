# Образец отчёта ночной проверки (плановый запуск 2026-12-11 23:10)

Копия `.local/nightly/2026-12-11.md` — отчёт планового запуска задачи `library-nightly-health` по cron `0 23 * * *`.
Проверяется прод https://otus-ai.silentharbor.ru/.

Время запуска: 23:10
Время ответа readiness: 0.121975 с

| Проверка                | Ожидалось            | Получено                        | Итог |
| ----------------------- | -------------------- | ------------------------------- | ---- |
| readiness               | 200, {"status":"ok"} | 200, {"status":"ok"}            | OK   |
| health                  | 200, {"status":"ok"} | 200, {"status":"ok"}            | OK   |
| Content-Security-Policy | есть                 | есть                            | OK   |
| X-Frame-Options         | есть                 | DENY                            | OK   |
| Referrer-Policy         | есть                 | strict-origin-when-cross-origin | OK   |
| X-Content-Type-Options  | nosniff              | nosniff                         | OK   |
| X-Powered-By            | нет                  | нет                             | OK   |

Итог: OK
