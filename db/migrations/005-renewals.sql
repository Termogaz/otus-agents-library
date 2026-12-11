-- 005: счётчик продлений выдачи (ДЗ-7, D-01). Существующие выдачи получают 0.
-- Применённый файл менять нельзя: контрольная сумма записана в schema_migrations.
-- Права library_api на loans выданы на всю таблицу в 001-schema.sql, отдельный grant не нужен.

alter table loans add column renewal_count integer not null default 0 check (renewal_count >= 0);
