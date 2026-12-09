import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Как nginx.conf и workflow: compose проверяется как текст, YAML-парсера среди зависимостей нет
const compose = readFileSync('docker-compose.yml', 'utf8')
  .split('\n')
  .filter((line) => !/^\s*#/.test(line))
  .join('\n');

// Сервис: от строки `  <имя>:` до следующего ключа на отступе в два пробела или до верхнего ключа
function serviceBlock(name: string): string {
  const start = compose.search(new RegExp(`^  ${name}:$`, 'm'));
  if (start === -1) return '';
  const rest = compose.slice(start + name.length + 3);
  const next = rest.search(/^ {0,2}\S/m);
  return next === -1 ? rest : rest.slice(0, next);
}

describe('docker-compose.yml', () => {
  it('restarts long-running services after a crash or a host reboot', () => {
    // Без политики перезапуска после перезагрузки VPS сайт отвечает 502, пока стек не поднимут руками
    for (const name of ['postgres', 'api', 'web']) {
      const block = serviceBlock(name);
      expect(block, `service ${name}`).not.toBe('');
      expect(block, name).toMatch(/^ {4}restart: unless-stopped$/m);
    }
  });

  it('does not restart the one-off tools service', () => {
    const tools = serviceBlock('tools');
    expect(tools).not.toBe('');
    expect(tools).not.toMatch(/^\s+restart:/m);
  });
});
