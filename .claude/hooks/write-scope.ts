// Hook PreToolUse агентов команды ДЗ-7 (D-05, D-10): запись только в зону роли, никаких `.env*`,
// Bash — только белый список. Роль приходит аргументом из frontmatter агента.
// Корень берётся из git по cwd вызова (worktree агента), а не из CLAUDE_PROJECT_DIR:
// у агента с isolation: worktree это корень основного checkout.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { exitWithFeedback, isMain } from './lib/hook-input.js';
import { expandBraces, isSecretOperand, isSecretPath } from './lib/secret-names.js';
import { parseShell } from './lib/shell.js';

// Зоны записи по ролям: префикс с `/` на конце — каталог, без него — один файл.
export const ROLE_ZONES = {
  backend: [
    'src/domain/',
    'src/server/',
    'db/migrations/',
    'tests/unit/',
    'docs/handoff/hw7-backend-report.md',
  ],
  // Вариант A (решение автора): старый клиент src/client/api.ts не в зоне, тексты — в src/client-v2/.
  frontend: ['src/client-v2/', 'tests/e2e/', 'tests/unit/', 'docs/handoff/hw7-frontend-report.md'],
} as const satisfies Record<string, readonly string[]>;

// API путей: path.posix или path.win32 (тесты проверяют Windows на любой ОС).
type PathApi = typeof path.posix;

export interface WriteScopeInput {
  toolName: string;
  file_path?: string;
  path?: string;
  pattern?: string;
  glob?: string;
  command?: string;
  root: string;
  // Каталог, от которого считаются относительные пути; по умолчанию корень.
  cwd?: string;
  role: string;
  pathApi?: PathApi;
}

const WRITE_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
const SHELL_METACHARS = /[;&|<>`\n]|\$\(/;
const ENV_REASON = 'write-scope: файлы .env* агенту недоступны — ни чтение, ни поиск, ни запись.';

const EXACT_COMMANDS = new Set([
  'npm test',
  'npm run typecheck',
  'npm run lint',
  'npm run format:check',
  'env -u http_proxy -u https_proxy -u HTTP_PROXY -u HTTPS_PROXY npm ci',
]);
const GIT_READ_SUBCOMMANDS = new Set(['status', 'diff', 'log', 'show']);
// Флаги vitest, которые не пишут файлы и не меняют конфиг (иначе --config запустил бы test:db).
const VITEST_VALUE_FLAGS = new Set(['-t', '--testNamePattern', '--reporter']);

function zonesOf(role: string): readonly string[] | null {
  return Object.hasOwn(ROLE_ZONES, role) ? ROLE_ZONES[role as keyof typeof ROLE_ZONES] : null;
}

function toSlashes(value: string): string {
  return value.replaceAll('\\', '/');
}

// Любая часть пути (после раскрытия скобок) начинается с `.env` — шаблоны тоже под запретом.
function isEnvLike(value: string): boolean {
  return expandBraces(toSlashes(value)).some((variant) =>
    variant.split('/').some((segment) => segment.startsWith('.env')),
  );
}

function hitsSecret(value: string): boolean {
  return isEnvLike(value) || isSecretPath(value) || isSecretOperand(value);
}

interface Ctx {
  root: string;
  base: string;
  api: PathApi;
}

// Путь относительно корня в виде `a/b/c`; null — путь вне корня.
function relativeToRoot(target: string, ctx: Ctx): string | null {
  const rel = ctx.api.relative(ctx.root, ctx.api.resolve(ctx.base, target));
  if (rel.startsWith('..') || ctx.api.isAbsolute(rel)) return null;
  return toSlashes(rel);
}

function inZone(target: string, zones: readonly string[], ctx: Ctx): boolean {
  const rel = relativeToRoot(target, ctx);
  if (rel === null || rel === '') return false;
  return zones.some((zone) => (zone.endsWith('/') ? `${rel}/`.startsWith(zone) : rel === zone));
}

function outsideZone(target: string, role: string, zones: readonly string[]): string {
  return `write-scope: роль ${role} пишет только в ${zones.join(', ')}; «${target}» вне зоны.`;
}

function checkWrite(target: string | undefined, role: string, zones: readonly string[], ctx: Ctx) {
  if (target === undefined || target === '') return 'write-scope: у вызова записи нет пути.';
  if (hitsSecret(target)) return ENV_REASON;
  return inZone(target, zones, ctx) ? null : outsideZone(target, role, zones);
}

// Шаблон глоба не должен выходить из корня: ни абсолютного пути, ни сегмента `..`.
function globEscapes(glob: string, ctx: Ctx): boolean {
  const slashed = toSlashes(glob);
  return ctx.api.isAbsolute(glob) || slashed.startsWith('/') || slashed.split('/').includes('..');
}

const OUTSIDE_SEARCH = 'write-scope: поиск вне worktree запрещён.';

function checkRead(input: WriteScopeInput, ctx: Ctx): string | null {
  const { toolName } = input;
  if (input.file_path !== undefined && hitsSecret(input.file_path)) return ENV_REASON;
  if (input.path !== undefined && hitsSecret(input.path)) return ENV_REASON;
  if (input.glob !== undefined && hitsSecret(input.glob)) return ENV_REASON;
  if (input.pattern !== undefined) {
    // У Glob pattern — глоб файлов; у Grep — регулярное выражение, обратные слеши в нём не разделители.
    const secret =
      toolName === 'Glob'
        ? hitsSecret(input.pattern)
        : isSecretPath(input.pattern) || isSecretOperand(input.pattern);
    if (secret) return ENV_REASON;
  }
  if (toolName === 'Grep' || toolName === 'Glob') {
    if (input.path !== undefined && relativeToRoot(input.path, ctx) === null) return OUTSIDE_SEARCH;
    if (input.glob !== undefined && globEscapes(input.glob, ctx)) return OUTSIDE_SEARCH;
    if (toolName === 'Glob' && input.pattern !== undefined && globEscapes(input.pattern, ctx)) {
      return OUTSIDE_SEARCH;
    }
  }
  return null;
}

function denyBash(command: string, why: string): string {
  return `write-scope: команда «${command}» запрещена: ${why}.`;
}

function checkGitAdd(args: string[], zones: readonly string[], ctx: Ctx): string | null {
  const paths = args.filter((a) => a !== '--');
  if (paths.length === 0) return 'нужны явные пути';
  for (const arg of paths) {
    if (arg.startsWith('-')) return `флаг ${arg} не разрешён, только явные пути`;
    if (hitsSecret(arg)) return 'файлы .env* недоступны';
    if (!inZone(arg, zones, ctx)) return `«${arg}» вне зоны`;
  }
  return null;
}

function checkGitCommit(args: string[], zones: readonly string[], ctx: Ctx): string | null {
  let hasMessage = false;
  const paths: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? '';
    if (arg === '-m') {
      if (i + 1 >= args.length) return 'у -m нет сообщения';
      hasMessage = true;
      i++;
    } else if (arg === '--') {
      paths.push(...args.slice(i + 1));
      break;
    } else if (arg.startsWith('-')) {
      return `флаг ${arg} не разрешён (только -m "сообщение")`;
    } else {
      paths.push(arg);
    }
  }
  if (!hasMessage) return 'нужно сообщение через -m';
  // Пути у коммита необязательны; если они есть — те же правила, что у git add.
  return paths.length === 0 ? null : checkGitAdd(paths, zones, ctx);
}

function checkVitest(args: string[]): string | null {
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? '';
    if (VITEST_VALUE_FLAGS.has(arg)) {
      i++;
      continue;
    }
    if (arg.startsWith('-')) {
      const name = arg.split('=')[0] ?? arg;
      if (VITEST_VALUE_FLAGS.has(name) && arg.includes('=')) continue;
      return `флаг ${arg} не разрешён`;
    }
    if (hitsSecret(arg)) return 'файлы .env* недоступны';
  }
  return null;
}

function checkPrettier(args: string[], zones: readonly string[], ctx: Ctx): string | null {
  const flags = args.filter((a) => a.startsWith('-'));
  const paths = args.filter((a) => !a.startsWith('-'));
  if (flags.length !== 1 || (flags[0] !== '--check' && flags[0] !== '--write')) {
    return 'нужен ровно один флаг: --check или --write';
  }
  if (paths.length === 0) return 'нужны явные пути';
  for (const arg of paths) {
    if (hitsSecret(arg)) return 'файлы .env* недоступны';
    if (!inZone(arg, zones, ctx)) return `«${arg}» вне зоны`;
  }
  return null;
}

function checkBash(command: string, zones: readonly string[], ctx: Ctx): string | null {
  const trimmed = command.trim();
  if (trimmed === '') return denyBash(trimmed, 'пустая команда');
  if (SHELL_METACHARS.test(trimmed)) {
    return denyBash(trimmed, 'нельзя ; & | < > ` $( и перевод строки');
  }
  const segments = parseShell(trimmed);
  if (segments.length !== 1) return denyBash(trimmed, 'только одна простая команда');
  const words = segments[0]?.words ?? [];
  // parseShell отбрасывает скобки: `(npm test)` даст ту же команду, поэтому текст должен начинаться с программы.
  if (!trimmed.startsWith(words[0] ?? '\0')) return denyBash(trimmed, 'нельзя скобки и группы');
  if (EXACT_COMMANDS.has(words.join(' '))) return null;

  const [program, sub, third, ...rest] = words;
  let why: string | null = 'не из белого списка роли';
  if (program === 'npx' && sub === 'vitest' && third === 'run') {
    why = checkVitest(rest);
  } else if (program === 'npx' && sub === 'prettier') {
    why = checkPrettier(third === undefined ? rest : [third, ...rest], zones, ctx);
  } else if (program === 'git' && sub !== undefined) {
    const args = third === undefined ? rest : [third, ...rest];
    if (GIT_READ_SUBCOMMANDS.has(sub)) {
      if (args.includes('--no-index')) why = '--no-index читает файлы вне репозитория';
      else if (args.some((a) => a.startsWith('--output'))) why = '--output пишет в файл';
      else if (args.some((a) => !a.startsWith('-') && hitsSecret(a))) {
        why = 'файлы .env* недоступны';
      } else why = null;
    } else if (sub === 'add') {
      why = checkGitAdd(args, zones, ctx);
    } else if (sub === 'commit') {
      why = checkGitCommit(args, zones, ctx);
    }
  }
  return why === null ? null : denyBash(trimmed, why);
}

// null — вызов разрешён; строка — причина отказа для агента.
export function checkWriteScope(input: WriteScopeInput): string | null {
  const zones = zonesOf(input.role);
  if (zones === null) {
    return `write-scope: неизвестная роль «${input.role}» — вызов запрещён.`;
  }
  const api = input.pathApi ?? path;
  const ctx: Ctx = { root: input.root, base: input.cwd ?? input.root, api };
  if (WRITE_TOOLS.has(input.toolName)) {
    return checkWrite(input.file_path, input.role, zones, ctx);
  }
  if (input.toolName === 'Bash') return checkBash(input.command ?? '', zones, ctx);
  return checkRead(input, ctx);
}

// Вход hook'а: свои поля Read/Grep/Glob, общей схемы hook-input для них не хватает.
const hookInputSchema = z.object({
  tool_name: z.string(),
  tool_input: z.object({
    file_path: z.string().optional(),
    path: z.string().optional(),
    pattern: z.string().optional(),
    glob: z.string().optional(),
    command: z.string().optional(),
  }),
  cwd: z.string(),
});

if (isMain(import.meta.url)) {
  try {
    const input = hookInputSchema.parse(JSON.parse(readFileSync(0, 'utf8')));
    const root = execFileSync('git', ['-C', input.cwd, 'rev-parse', '--show-toplevel'], {
      encoding: 'utf8',
    }).trim();
    const reason = checkWriteScope({
      toolName: input.tool_name,
      ...input.tool_input,
      root,
      cwd: input.cwd,
      role: process.argv[2] ?? '',
    });
    if (reason) exitWithFeedback(reason);
  } catch (error) {
    exitWithFeedback(`write-scope: не удалось проверить вызов (${String(error)}).`);
  }
}
