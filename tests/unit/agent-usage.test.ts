import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { summarizeUsage } from '../../scripts/agent-usage.js';

const MARKER = 'SECRET-TEXT-MARKER';

// Строка ответа модели в формате транскрипта Claude Code
function assistant(
  id: string,
  timestamp: string,
  usage: { input: number; output: number; creation: number; read: number },
  text = 'ответ',
): string {
  return JSON.stringify({
    type: 'assistant',
    timestamp,
    message: {
      id,
      role: 'assistant',
      content: [{ type: 'text', text }],
      usage: {
        input_tokens: usage.input,
        output_tokens: usage.output,
        cache_creation_input_tokens: usage.creation,
        cache_read_input_tokens: usage.read,
      },
    },
  });
}

const userLine = JSON.stringify({
  type: 'user',
  timestamp: '2026-12-11T10:00:30.000Z',
  message: { role: 'user', content: MARKER },
});

const lines = [
  assistant('msg_a', '2026-12-11T10:00:00.000Z', {
    input: 10,
    output: 5,
    creation: 100,
    read: 1000,
  }),
  assistant('msg_a', '2026-12-11T10:00:01.000Z', {
    input: 10,
    output: 20,
    creation: 100,
    read: 1000,
  }),
  assistant('msg_a', '2026-12-11T10:00:02.000Z', {
    input: 10,
    output: 7,
    creation: 100,
    read: 1000,
  }),
  userLine,
  'это не JSON {',
  assistant(
    'msg_b',
    '2026-12-11T10:05:00.000Z',
    { input: 3, output: 4, creation: 0, read: 50 },
    MARKER,
  ),
];

describe('summarizeUsage', () => {
  it('sums the four usage fields once per message id', () => {
    const s = summarizeUsage(lines);
    expect(s.messages).toBe(2);
    expect(s.inputTokens).toBe(13);
    expect(s.cacheCreationTokens).toBe(100);
    expect(s.cacheReadTokens).toBe(1050);
    expect(s.totalTokens).toBe(13 + 24 + 100 + 1050);
  });

  it('keeps the row with the largest output_tokens when one message id repeats', () => {
    expect(summarizeUsage(lines).outputTokens).toBe(20 + 4);
  });

  it('skips rows without usage and lines that are not valid JSON and counts the skipped lines', () => {
    expect(summarizeUsage(lines).skippedLines).toBe(2);
  });

  it('limits the sum to rows inside the from and to window', () => {
    const s = summarizeUsage(lines, {
      from: new Date('2026-12-11T10:01:00.000Z'),
      to: new Date('2026-12-11T10:10:00.000Z'),
    });
    expect(s.messages).toBe(1);
    expect(s.outputTokens).toBe(4);
  });

  it('reports the first and last timestamp and the duration in seconds', () => {
    const s = summarizeUsage(lines);
    expect(s.firstAt).toBe('2026-12-11T10:00:00.000Z');
    expect(s.lastAt).toBe('2026-12-11T10:05:00.000Z');
    expect(s.durationSeconds).toBe(300);
  });
});

describe('agent-usage CLI', () => {
  const root = path.resolve(__dirname, '..', '..');
  let dir = '';

  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = '';
  });

  it('prints only numbers, timestamps and file names from the CLI', () => {
    dir = mkdtempSync(path.join(tmpdir(), 'agent-usage-'));
    const file = path.join(dir, 'agent-x.jsonl');
    writeFileSync(file, lines.join('\n') + '\n');
    const result = spawnSync(
      process.execPath,
      ['--import', 'tsx', path.join(root, 'scripts', 'agent-usage.ts'), file],
      { cwd: root, encoding: 'utf8' },
    );
    expect(result.status).toBe(0);
    expect(result.stdout).not.toContain(MARKER);
    expect(result.stdout).not.toContain(dir);
    const out: unknown = JSON.parse(result.stdout);
    expect(out).toMatchObject({
      files: [{ file: 'agent-x.jsonl', messages: 2, outputTokens: 24 }],
      total: { messages: 2, totalTokens: 1187 },
    });
  });
});
