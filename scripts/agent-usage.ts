// Подсчёт токенов по транскриптам Claude Code (JSONL) без сторонних пакетов.
// Выводит только числа, времена и имена файлов: текст сообщений в вывод не попадает.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface UsageWindow {
  from?: Date;
  to?: Date;
}

export interface UsageSummary {
  inputTokens: number;
  outputTokens: number;
  cacheCreationTokens: number;
  cacheReadTokens: number;
  totalTokens: number;
  messages: number;
  skippedLines: number;
  firstAt: string | null;
  lastAt: string | null;
  durationSeconds: number;
}

interface UsageRow {
  id: string;
  at: Date;
  input: number;
  output: number;
  creation: number;
  read: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function num(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

// Разбор одной строки: null, если строка не JSON или в ней нет usage ответа модели
function parseRow(line: string): UsageRow | null {
  let data: unknown;
  try {
    data = JSON.parse(line);
  } catch {
    return null;
  }
  if (!isRecord(data) || typeof data.timestamp !== 'string') return null;
  const message = data.message;
  if (!isRecord(message) || typeof message.id !== 'string') return null;
  const usage = message.usage;
  if (!isRecord(usage)) return null;
  const at = new Date(data.timestamp);
  if (Number.isNaN(at.getTime())) return null;
  return {
    id: message.id,
    at,
    input: num(usage.input_tokens),
    output: num(usage.output_tokens),
    creation: num(usage.cache_creation_input_tokens),
    read: num(usage.cache_read_input_tokens),
  };
}

export function summarizeUsage(lines: string[], window: UsageWindow = {}): UsageSummary {
  // Один ответ модели пишется несколькими строками с тем же message.id:
  // берём строку с наибольшим output_tokens (последнее состояние ответа)
  const byId = new Map<string, UsageRow>();
  let skippedLines = 0;
  for (const line of lines) {
    if (line.trim() === '') continue;
    const row = parseRow(line);
    if (!row) {
      skippedLines += 1;
      continue;
    }
    if (window.from && row.at < window.from) continue;
    if (window.to && row.at > window.to) continue;
    const prev = byId.get(row.id);
    if (!prev || row.output > prev.output) {
      byId.set(row.id, prev ? { ...row, at: prev.at < row.at ? prev.at : row.at } : row);
    }
  }

  const summary: UsageSummary = {
    inputTokens: 0,
    outputTokens: 0,
    cacheCreationTokens: 0,
    cacheReadTokens: 0,
    totalTokens: 0,
    messages: byId.size,
    skippedLines,
    firstAt: null,
    lastAt: null,
    durationSeconds: 0,
  };
  let first: Date | null = null;
  let last: Date | null = null;
  for (const row of byId.values()) {
    summary.inputTokens += row.input;
    summary.outputTokens += row.output;
    summary.cacheCreationTokens += row.creation;
    summary.cacheReadTokens += row.read;
    if (!first || row.at < first) first = row.at;
    if (!last || row.at > last) last = row.at;
  }
  summary.totalTokens =
    summary.inputTokens +
    summary.outputTokens +
    summary.cacheCreationTokens +
    summary.cacheReadTokens;
  if (first && last) {
    summary.firstAt = first.toISOString();
    summary.lastAt = last.toISOString();
    summary.durationSeconds = Math.round((last.getTime() - first.getTime()) / 1000);
  }
  return summary;
}

const USAGE = 'Использование: agent-usage <файл.jsonl>... [--from <ISO-время>] [--to <ISO-время>]';

function parseDate(value: string | undefined): Date | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export async function main(argv: string[]): Promise<number> {
  const files: string[] = [];
  const window: UsageWindow = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--from' || arg === '--to') {
      const d = parseDate(argv[i + 1]);
      if (!d) {
        process.stderr.write(`${USAGE}\n`);
        return 2;
      }
      if (arg === '--from') window.from = d;
      else window.to = d;
      i += 1;
    } else if (arg !== undefined) {
      files.push(arg);
    }
  }
  if (files.length === 0) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }

  const results: Array<UsageSummary & { file: string }> = [];
  const all: string[] = [];
  for (const file of files) {
    const lines = (await readFile(file, 'utf8')).split(/\r?\n/);
    all.push(...lines);
    results.push({ file: path.basename(file), ...summarizeUsage(lines, window) });
  }
  const output = {
    window: { from: window.from?.toISOString() ?? null, to: window.to?.toISOString() ?? null },
    files: results,
    total: summarizeUsage(all, window),
  };
  process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
  return 0;
}

const invoked = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (invoked === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (error: unknown) => {
      process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
      process.exitCode = 1;
    },
  );
}
