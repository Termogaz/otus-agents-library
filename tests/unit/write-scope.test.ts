import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkWriteScope, ROLE_ZONES } from '../../.claude/hooks/write-scope.js';

// Чистая функция проверяется на posix-путях с корнем /repo и на path.win32 с корнем C:\repo.
const ROOT = '/repo';
const WIN_ROOT = 'C:\\repo';
const ROLES = Object.keys(ROLE_ZONES);

function tool(toolName: string, fields: Record<string, string>, role = 'backend') {
  return checkWriteScope({ toolName, ...fields, root: ROOT, role, pathApi: path.posix });
}

function winTool(toolName: string, fields: Record<string, string>, role = 'backend') {
  return checkWriteScope({ toolName, ...fields, root: WIN_ROOT, role, pathApi: path.win32 });
}

function bash(command: string, role = 'backend') {
  return tool('Bash', { command }, role);
}

describe('write-scope zones', () => {
  it.each([
    ['Write', '/repo/src/domain/loans.ts'],
    ['Edit', '/repo/src/server/app.ts'],
    ['Write', '/repo/db/migrations/005-loan-renewal-count.sql'],
    ['Edit', '/repo/tests/unit/loans.test.ts'],
    ['Write', '/repo/docs/handoff/hw7-backend-report.md'],
    ['Write', 'src/domain/renewal.ts'],
  ])(
    'allows backend to write inside src/domain, src/server, db/migrations, tests/unit and its report: %s %s',
    (toolName, filePath) => {
      expect(tool(toolName, { file_path: filePath })).toBeNull();
    },
  );

  it.each([
    '/repo/src/client-v2/App.tsx',
    '/repo/src/client/api.ts',
    '/repo/.claude/settings.json',
    '/repo/.claude/hooks/write-scope.ts',
    '/repo/.claude/agents/backend.md',
    '/repo/package.json',
    '/repo/package-lock.json',
    '/repo/docs/memory.md',
    '/repo/docs/handoff/hw7-frontend-report.md',
    '/repo/docs/handoff/hw7-renew-contract.md',
    '/repo/tests/db/renew.test.ts',
    '/repo/src/domainx/loans.ts',
    '/repo/src/domain/../../package.json',
    '/repo/../library/src/domain/loans.ts',
    '/other/src/domain/loans.ts',
    '../outside.ts',
    '/repo',
  ])(
    'denies backend writes to src/client-v2, .claude, package.json and paths outside the worktree root: %s',
    (filePath) => {
      expect(tool('Write', { file_path: filePath })).toContain('вне зоны');
      expect(tool('Edit', { file_path: filePath })).toContain('вне зоны');
    },
  );

  it('denies a write tool call without a file path', () => {
    expect(tool('Write', {})).not.toBeNull();
  });

  it.each([
    '/repo/src/client-v2/App.tsx',
    'src/client-v2/api/live-client.ts',
    '/repo/tests/e2e/v2-renew.spec.ts',
    '/repo/tests/unit/live-client.test.ts',
    '/repo/docs/handoff/hw7-frontend-report.md',
  ])(
    'allows frontend to write inside src/client-v2, tests/e2e, tests/unit and its report: %s',
    (filePath) => {
      expect(tool('Write', { file_path: filePath }, 'frontend')).toBeNull();
    },
  );

  // Вариант A (решение автора, задача 2 плана 10-01): старый клиент src/client/api.ts frontend не трогает.
  it.each([
    '/repo/src/server/app.ts',
    '/repo/db/migrations/005-x.sql',
    '/repo/src/client/api.ts',
    '/repo/src/domain/loans.ts',
    '/repo/docs/handoff/hw7-backend-report.md',
    '/repo/tests/db/renew.test.ts',
    '/repo/.claude/agents/frontend.md',
  ])('denies frontend writes outside its zone: %s', (filePath) => {
    expect(tool('Edit', { file_path: filePath }, 'frontend')).toContain('вне зоны');
  });

  it('denies frontend writes to env files', () => {
    expect(tool('Write', { file_path: '/repo/.env' }, 'frontend')).toMatch(/\.env/);
  });

  it('keeps backend out of tests/db under variant A', () => {
    expect(tool('Write', { file_path: '/repo/tests/db/renew.test.ts' })).toContain('вне зоны');
  });
});

describe('write-scope env files', () => {
  const envCalls: [string, Record<string, string>][] = [
    ['Read', { file_path: '/repo/.env' }],
    ['Read', { file_path: '/repo/.env.local' }],
    ['Read', { file_path: '/repo/.env.example' }],
    ['Read', { file_path: '/repo/src/server/.env' }],
    ['Read', { file_path: '/repo/../../../.env' }],
    ['Grep', { pattern: 'DATABASE_URL', path: '/repo/.env' }],
    ['Grep', { pattern: 'DATABASE_URL', glob: '.env*' }],
    ['Grep', { pattern: 'DATABASE_URL', glob: '**/.env.local' }],
    ['Grep', { pattern: 'DATABASE_URL', glob: '{.env,x}' }],
    ['Grep', { pattern: '.env' }],
    ['Glob', { pattern: '**/.env*' }],
    ['Glob', { pattern: '.env' }],
    ['Glob', { pattern: '*', path: '/repo/.env.d' }],
    ['Write', { file_path: '/repo/src/server/.env' }],
    ['Edit', { file_path: '/repo/.env' }],
    ['Write', { file_path: '/repo/tests/unit/.env.test' }],
  ];

  const envCommands = [
    'git show HEAD:.env',
    'git diff HEAD -- .env.local',
    'git log -p -- :(top).env',
    'git diff --no-index /dev/null .env',
    'git add src/server/.env',
    'npx prettier --check src/server/.env.local',
    'npx vitest run .env',
  ];

  it.each(ROLES.flatMap((role) => envCalls.map(([toolName, fields]) => [role, toolName, fields])))(
    'denies reading, searching and writing env files for every role: %s %s %o',
    (role, toolName, fields) => {
      expect(tool(toolName as string, fields as Record<string, string>, role as string)).toMatch(
        /\.env/,
      );
    },
  );

  it.each(ROLES.flatMap((role) => envCommands.map((command) => [role, command])))(
    'denies reading, searching and writing env files for every role through Bash: %s %s',
    (role, command) => {
      expect(bash(command as string, role as string)).not.toBeNull();
    },
  );

  it.each<[string, Record<string, string>]>([
    ['Read', { file_path: '/repo/src/domain/loans.ts' }],
    ['Read', { file_path: '/repo/docs/handoff/hw7-renew-contract.md' }],
    ['Read', { file_path: '/repo/.claude/rules/domain.md' }],
    ['Grep', { pattern: 'process\\.env', path: '/repo/src' }],
    ['Grep', { pattern: 'returnBook', glob: '*.ts' }],
    ['Glob', { pattern: 'src/**/*.ts' }],
    ['Glob', { pattern: 'tests/unit/*.test.ts', path: '/repo' }],
  ])(
    'allows reading and searching project files that are not env files: %s %o',
    (toolName, fields) => {
      expect(tool(toolName, fields)).toBeNull();
    },
  );

  it.each<[string, Record<string, string>]>([
    ['Grep', { pattern: 'DATABASE_URL', path: '/repo/../..', glob: '.e*' }],
    ['Grep', { pattern: 'DATABASE_URL', path: '/other' }],
    ['Glob', { pattern: '.e*', path: '/repo/../..' }],
    ['Glob', { pattern: '../../.e*' }],
    ['Glob', { pattern: '/other/**' }],
    ['Grep', { pattern: 'x', glob: '../**' }],
  ])('denies searching outside the worktree root: %s %o', (toolName, fields) => {
    expect(tool(toolName, fields)).toContain('вне worktree');
  });
});

describe('write-scope roles', () => {
  it.each(['', 'reviewer', 'admin', 'constructor', '__proto__', 'toString', 'Backend'])(
    'denies any write for an unknown or empty role: "%s"',
    (role) => {
      expect(tool('Write', { file_path: '/repo/src/domain/loans.ts' }, role)).toContain('роль');
      expect(bash('npm test', role)).toContain('роль');
    },
  );
});

describe('write-scope Windows paths', () => {
  it.each([
    'C:\\repo\\src\\domain\\loans.ts',
    'c:\\REPO\\src\\server\\app.ts',
    'C:/repo/tests/unit/loans.test.ts',
    'src\\domain\\renewal.ts',
    'C:\\repo\\docs\\handoff\\hw7-backend-report.md',
  ])(
    'resolves Windows paths with path.win32 and rejects relative paths that start with ..: allows %s',
    (filePath) => {
      expect(winTool('Write', { file_path: filePath })).toBeNull();
    },
  );

  it.each([
    'C:\\repo\\src\\client-v2\\App.tsx',
    'D:\\repo\\src\\domain\\loans.ts',
    '..\\outside\\src\\domain\\loans.ts',
    'C:\\repo\\..\\library\\src\\domain\\loans.ts',
    'C:\\repo\\src\\domain\\..\\..\\.claude\\settings.json',
    '\\\\server\\share\\src\\domain\\loans.ts',
    'C:\\repo\\.claude\\agents\\backend.md',
  ])(
    'resolves Windows paths with path.win32 and rejects relative paths that start with ..: denies %s',
    (filePath) => {
      expect(winTool('Write', { file_path: filePath })).toContain('вне зоны');
    },
  );

  it.each([
    ['Read', { file_path: 'C:\\repo\\..\\..\\.env' }],
    ['Read', { file_path: 'C:\\MY\\projects2\\library\\.env.local' }],
    ['Write', { file_path: 'C:\\repo\\src\\server\\.env' }],
    ['Grep', { pattern: 'x', glob: 'src\\**\\.env*' }],
  ] as [string, Record<string, string>][])(
    'resolves Windows paths with path.win32 and rejects relative paths that start with ..: env %s %o',
    (toolName, fields) => {
      expect(winTool(toolName, fields)).toMatch(/\.env/);
    },
  );

  it('resolves Windows paths with path.win32 and rejects relative paths that start with ..: bash git add', () => {
    expect(
      winTool('Bash', { command: 'git add src/domain/loans.ts tests/unit/loans.test.ts' }),
    ).toBeNull();
    expect(
      winTool('Bash', { command: 'git add ..\\library\\src\\domain\\loans.ts' }),
    ).not.toBeNull();
  });
});

describe('write-scope Bash whitelist', () => {
  it.each([
    'npm test',
    'npm run typecheck',
    'npm run lint',
    'npm run format:check',
    'npx vitest run',
    'npx vitest run tests/unit/loans.test.ts -t "renews loan"',
    'npx vitest run tests/unit/loans.test.ts --testNamePattern=renew',
    'npx prettier --check src/domain/loans.ts',
    'npx prettier --write src/domain/loans.ts tests/unit/loans.test.ts',
    'npx prettier --write src/server/',
    'git status',
    'git status --short',
    'git diff HEAD~1',
    'git diff --stat -- src/domain',
    'git log --oneline -5',
    'git show --stat HEAD',
    'git add src/domain/loans.ts tests/unit/loans.test.ts',
    'git add db/migrations/005-loan-renewal-count.sql',
    'git add -- docs/handoff/hw7-backend-report.md',
    'git commit -m "feat: продление выдачи в домене"',
    'git commit -m "feat: продление выдачи" -m "Тело коммита."',
    'env -u http_proxy -u https_proxy -u HTTP_PROXY -u HTTPS_PROXY npm ci',
  ])(
    'allows whitelisted Bash commands and denies shell metacharacters, git add -A, git commit -a, npm run check and test:db: allows %s',
    (command) => {
      expect(bash(command)).toBeNull();
    },
  );

  it.each([
    '',
    'npm test; cat .env',
    'npm test && git push',
    'npm test | tee out.txt',
    'npm test > out.txt',
    'npm test < input.txt',
    'npm test &',
    'echo $(cat .env)',
    'echo `id`',
    'npm test\nrm -rf src',
    '(npm test)',
    '{ npm test; }',
    'X=1 npm test',
    'git add -A',
    'git add --all',
    'git add -u',
    'git add .',
    'git add',
    'git add -f src/domain/loans.ts',
    'git add src/client-v2/App.tsx',
    'git add package.json',
    'git add :/',
    'git add src/domain/../../.claude/settings.json',
    'git commit -a -m x',
    'git commit -am x',
    'git commit --all -m x',
    'git commit --amend -m x',
    'git commit --no-verify -m x',
    'git commit -n -m x',
    'git commit -F msg.txt',
    'git commit',
    'git commit -m',
    'git commit -m x src/client-v2/App.tsx',
    'npm run check',
    'npm run test:db',
    'npm run format',
    'npm run dev',
    'npm run test:e2e',
    'npm install left-pad',
    'npm i',
    'npm ci',
    'npm test -- --config vitest.db.config.ts',
    'npx vitest',
    'npx vitest run --config vitest.db.config.ts',
    'npx vitest run -c vitest.db.config.ts',
    'npx vitest run --outputFile=../report.json',
    'npx vitest run --coverage',
    'npx prettier --write .',
    'npx prettier --write src/client-v2/App.tsx',
    'npx prettier --write --plugin=evil src/domain/loans.ts',
    'npx prettier src/domain/loans.ts',
    'npx playwright test',
    'npx tsx script.ts',
    'git push',
    'git push origin feat/hw7-renew-backend',
    'git diff --no-index a.txt b.txt',
    'git log --output=log.txt',
    'git -C .. status',
    'git checkout main',
    'git switch -c x',
    'git reset --hard',
    'git stash',
    'git branch x',
    'git merge main',
    'git rebase main',
    'git worktree add ../x',
    'rm -rf src',
    'cat .env',
    'node -e "1"',
    'curl https://example.com',
    'bash -c "npm test"',
  ])(
    'allows whitelisted Bash commands and denies shell metacharacters, git add -A, git commit -a, npm run check and test:db: denies %s',
    (command) => {
      expect(bash(command)).not.toBeNull();
    },
  );
});

describe('write-scope hook script', () => {
  const root = path.resolve(import.meta.dirname, '../..');
  const script = path.join(root, '.claude', 'hooks', 'write-scope.ts');
  // tsx запускается через node и cli.mjs: shell-скрипт node_modules/.bin/tsx на Windows не запускается spawnSync.
  const tsxCli = path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs');

  function runHook(stdin: string, role = 'backend') {
    return spawnSync(process.execPath, [tsxCli, script, role], {
      input: stdin,
      timeout: 15000,
      encoding: 'utf8',
    });
  }

  function writeCall(...segments: string[]): string {
    return JSON.stringify({
      tool_name: 'Write',
      tool_input: { file_path: path.join(root, ...segments), content: 'x' },
      cwd: root,
    });
  }

  it('exits with code 2 and a reason when the script denies a write outside the zone', () => {
    const result = runHook(writeCall('src', 'client-v2', 'x.tsx'));
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('вне зоны');
  }, 20000);

  it('exits with code 0 when the script allows a write inside the zone', () => {
    expect(runHook(writeCall('src', 'domain', 'x.ts')).status).toBe(0);
  }, 20000);

  it('fails closed with code 2 when the input cannot be parsed', () => {
    const result = runHook('не json');
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('не удалось проверить вызов');
  }, 20000);

  it('fails closed with code 2 when the role argument is missing', () => {
    const result = runHook(writeCall('src', 'domain', 'x.ts'), '');
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('роль');
  }, 20000);
});

describe('write-scope agent wiring', () => {
  const root = path.resolve(import.meta.dirname, '../..');

  it('wires backend agent to the hook with its role, sonnet model, maxTurns and worktree isolation', () => {
    const agent = readFileSync(path.join(root, '.claude', 'agents', 'backend.md'), 'utf8');
    expect(agent).toMatch(/^name: backend$/m);
    expect(agent).toMatch(/^model: sonnet$/m);
    expect(agent).toMatch(/^maxTurns: 40$/m);
    expect(agent).toMatch(/^isolation: worktree$/m);
    expect(agent).toMatch(/^\s+- matcher: Edit\|Write\|Read\|Grep\|Glob\|Bash$/m);
    expect(agent).toContain('.claude/hooks/write-scope.ts backend');
  });
});
