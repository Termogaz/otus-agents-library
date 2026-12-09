import type { RequestHandler } from 'express';

// Пути мониторинга: их успешные ответы в лог не пишутся, чтобы пробы не забивали его шумом
const HEALTH_PATHS = new Set(['/api/health', '/api/health/ready']);
const MAX_PATH_LENGTH = 512;

// Одна JSON-строка на запрос после ответа. Пишутся только поля из белого списка:
// time, method, path, status, durationMs и errorCode (если отказ дал код).
// Заголовки (cookie, Authorization), тела, IP и query-строка не читаются вовсе: в них лежат
// сессии, пароли и персональные данные. JSON.stringify экранирует переводы строк и управляющие
// символы в пути, поэтому клиент не может подделать соседнюю строку лога. Запись одним вызовом
// write: при параллельных запросах строки не перемешиваются.
export function requestLog(
  write: (line: string) => void,
  now: () => Date = () => new Date(),
): RequestHandler {
  return (req, res, next) => {
    const startedAt = process.hrtime.bigint();
    const time = now().toISOString();
    res.on('finish', () => {
      const path = req.originalUrl.split('?')[0]?.slice(0, MAX_PATH_LENGTH) ?? '';
      if (HEALTH_PATHS.has(path) && res.statusCode < 400) return;
      const errorCode: unknown = res.locals['errorCode'];
      write(
        JSON.stringify({
          time,
          method: req.method,
          path,
          status: res.statusCode,
          durationMs: Number((process.hrtime.bigint() - startedAt) / 1_000_000n),
          ...(typeof errorCode === 'string' ? { errorCode } : {}),
        }),
      );
    });
    next();
  };
}
