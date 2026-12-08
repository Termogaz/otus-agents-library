import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// YAML-парсера среди прямых зависимостей нет: workflow проверяется как текст, как docker/nginx.conf
const raw = readFileSync('.github/workflows/ci.yml', 'utf8');

// Строки-комментарии не считаются: в них можно объяснять, почему чего-то нет
const ci = raw
  .split('\n')
  .filter((line) => !/^\s*#/.test(line))
  .join('\n');

// Верхнеуровневый ключ (отступ 0) до следующего ключа на отступе 0 или до конца файла
function topBlock(key: string): string {
  const start = ci.search(new RegExp(`^${key}:`, 'm'));
  if (start === -1) return '';
  const rest = ci.slice(start + key.length + 1);
  const next = rest.search(/^\S/m);
  return next === -1 ? rest : rest.slice(0, next);
}

// Job: от строки `  <имя>:` до следующего ключа на отступе в два пробела или до конца файла
function jobBlock(name: string): string {
  const start = ci.search(new RegExp(`^  ${name}:$`, 'm'));
  if (start === -1) return '';
  const rest = ci.slice(start + name.length + 3);
  const next = rest.search(/^ {2}\S/m);
  return next === -1 ? rest : rest.slice(0, next);
}

describe('.github/workflows/ci.yml', () => {
  it('runs on every pull request and on push to main', () => {
    const on = topBlock('on');
    expect(on).toMatch(/^ {2}pull_request:\n {4}branches: \[main\]/m);
    expect(on).toMatch(/^ {2}push:\n {4}branches: \[main\]/m);
    // pull_request_target отдавал бы коду из форка секреты и право записи
    expect(ci).not.toContain('pull_request_target');
  });

  it('has no path filters so required checks always report', () => {
    expect(ci).not.toMatch(/^\s*paths(-ignore)?:/m);
  });

  it('defines jobs checks, db and e2e with fixed names and no matrix', () => {
    for (const name of ['checks', 'db', 'e2e']) {
      const block = jobBlock(name);
      expect(block, `job ${name}`).not.toBe('');
      // Имя check в GitHub равно name: job'а, защита ветки ссылается на него
      expect(block).toMatch(new RegExp(`^ {4}name: ${name}$`, 'm'));
    }
    expect(ci).not.toMatch(/^\s*(strategy|matrix):/m);
    const jobs = topBlock('jobs').match(/^ {2}[\w-]+:$/gm) ?? [];
    expect(jobs.map((line) => line.trim())).toEqual(['checks:', 'db:', 'e2e:']);
  });

  it('runs prod npm audit with high threshold in checks job', () => {
    const checks = jobBlock('checks');
    const install = checks.indexOf('- run: npm ci');
    const audit = checks.indexOf('npm audit --audit-level=high --omit=dev');
    expect(install).toBeGreaterThan(-1);
    expect(audit).toBeGreaterThan(install);
    // Шаг аудита блокирующий: информационный режим прятал бы уязвимости prod
    expect(checks).not.toContain('continue-on-error');
  });

  it('builds the production client and server in checks job', () => {
    // Сборка как в Dockerfile: иначе сломанная сборка всплывёт только на VPS после мерджа
    const checks = jobBlock('checks');
    const install = checks.indexOf('- run: npm ci');
    expect(install).toBeGreaterThan(-1);
    expect(checks.indexOf('- run: npm run build')).toBeGreaterThan(install);
    expect(checks.indexOf('- run: npx tsc -p tsconfig.server.json --noEmit')).toBeGreaterThan(
      install,
    );
  });

  it('grants a read-only token and cancels superseded runs of the same ref', () => {
    expect(topBlock('permissions')).toMatch(/^ {2}contents: read$/m);
    const concurrency = topBlock('concurrency');
    expect(concurrency).toContain('group: ci-${{ github.ref }}');
    expect(concurrency).toContain('cancel-in-progress: true');
  });

  it('uses no repository secrets', () => {
    expect(ci).not.toContain('secrets.');
  });

  it('creates project roles from init-roles.sh before db and e2e suites', () => {
    for (const [name, suite] of [
      ['db', 'npm run test:db'],
      ['e2e', 'npm run test:e2e'],
    ] as const) {
      const block = jobBlock(name);
      const roles = block.indexOf('init-roles.sh');
      expect(roles, `roles step in ${name}`).toBeGreaterThan(-1);
      expect(block.indexOf(suite), `suite in ${name}`).toBeGreaterThan(roles);
    }
  });

  it('gives db and e2e their own postgres service', () => {
    for (const name of ['db', 'e2e']) {
      const block = jobBlock(name);
      expect(block, name).toContain('postgres:17-alpine');
      expect(block, name).toContain('pg_isready');
    }
  });

  it('runs e2e against the local dev server', () => {
    const e2e = jobBlock('e2e');
    // Адрес внешнего сервера переключил бы Playwright с npm run dev на чужой хост
    expect(ci).not.toContain('E2E_BASE_URL');
    expect(e2e).toContain('TEST_DATABASE_URL');
    expect(e2e).toContain('npm run test:e2e');
  });

  it('uploads the playwright report only on failure', () => {
    const e2e = jobBlock('e2e');
    expect(e2e).toMatch(/uses: actions\/upload-artifact@v\d+\n\s+if: failure\(\)/);
    expect(e2e).toContain('playwright-report/');
  });

  it('requires exactly the ci job names in the branch protection payload', () => {
    // Защита ссылается на имена check'ов: расхождение с job'ами навсегда блокирует мердж
    const payload = JSON.parse(readFileSync('docs/branch-protection.json', 'utf8')) as {
      required_status_checks: { strict: boolean; checks: { context: string }[] };
      enforce_admins: boolean;
      required_pull_request_reviews: { required_approving_review_count: number };
    };
    const contexts = payload.required_status_checks.checks.map((check) => check.context).sort();
    const jobs = (topBlock('jobs').match(/^ {2}[\w-]+:$/gm) ?? [])
      .map((line) => line.trim().slice(0, -1))
      .sort();
    expect(contexts).toEqual(jobs);
    expect(payload.required_status_checks.strict).toBe(true);
    expect(payload.enforce_admins).toBe(true);
    // 0 одобрений: иначе автор не смерджит собственный PR, ревью даёт агент reviewer
    expect(payload.required_pull_request_reviews.required_approving_review_count).toBe(0);
  });
});

// Тот же приём, что для ci.yml: текст без строк-комментариев
const deploy = readFileSync('.github/workflows/deploy.yml', 'utf8')
  .split('\n')
  .filter((line) => !/^\s*#/.test(line))
  .join('\n');

function deployTop(key: string): string {
  const start = deploy.search(new RegExp(`^${key}:`, 'm'));
  if (start === -1) return '';
  const rest = deploy.slice(start + key.length + 1);
  const next = rest.search(/^\S/m);
  return next === -1 ? rest : rest.slice(0, next);
}

describe('.github/workflows/deploy.yml', () => {
  it('deploys only on push to main and on manual dispatch', () => {
    const on = deployTop('on');
    expect(on).toMatch(/^ {2}push:\n {4}branches: \[main\]/m);
    expect(on).toMatch(/^ {2}workflow_dispatch:/m);
    // Секреты деплоя не должны быть доступны коду из pull request
    expect(deploy).not.toContain('pull_request');
  });

  it('never runs two deploys at once and never cancels a running one', () => {
    const concurrency = deployTop('concurrency');
    expect(concurrency).toMatch(/^ {2}group: deploy$/m);
    expect(concurrency).toMatch(/^ {2}cancel-in-progress: false$/m);
  });

  it('checks the host key strictly against the known_hosts secret', () => {
    expect(deploy).toContain('StrictHostKeyChecking=yes');
    expect(deploy).toContain('IdentitiesOnly=yes');
    // Ключ хоста нельзя отключать или получать на лету: он берётся только из секрета
    expect(deploy).not.toMatch(/StrictHostKeyChecking[= ]+(no|accept-new|off)/);
    expect(deploy).not.toContain('keyscan');
    expect(deploy).toMatch(/^\s+DEPLOY_KNOWN_HOSTS: \$\{\{ secrets\.DEPLOY_KNOWN_HOSTS \}\}$/m);
    expect(deploy).toMatch(/"\$DEPLOY_KNOWN_HOSTS" > ~\/\.ssh\/known_hosts/);
  });

  it('passes secrets only through env mappings', () => {
    const lines = deploy.split('\n').filter((line) => line.includes('${{ secrets.'));
    expect(lines.length).toBeGreaterThanOrEqual(5);
    for (const line of lines) {
      // Подстановка в текст скрипта позволила бы инъекцию и случайный вывод значения
      expect(line.trim(), line).toMatch(/^(\w+): \$\{\{ secrets\.(\w+) \}\}$/);
      const [, name, secret] = line.trim().match(/^(\w+): \$\{\{ secrets\.(\w+) \}\}$/) ?? [];
      expect(name).toBe(secret);
    }
    // set -x напечатал бы раскрытые значения переменных в лог
    expect(deploy).not.toMatch(/set -\w*x/);
  });

  it('pulls fast-forward only and migrates before restarting services', () => {
    const pull = deploy.indexOf('--ff-only');
    const migrate = deploy.indexOf('migrate.js');
    const restart = deploy.indexOf('up -d --build --wait');
    expect(pull).toBeGreaterThan(-1);
    expect(migrate).toBeGreaterThan(pull);
    // Новый api не должен стартовать на старой схеме
    expect(restart).toBeGreaterThan(migrate);
  });

  it('fails unless readiness answers on the public address', () => {
    const curl = deploy.split('\n').find((line) => line.includes('/api/health/ready')) ?? '';
    expect(curl).toContain('https://otus-ai.silentharbor.ru/api/health/ready');
    for (const flag of ['--fail', '--retry ', '--retry-all-errors']) {
      expect(curl, flag).toContain(flag);
    }
  });

  it('runs the deploy job in the production environment', () => {
    // Секреты DEPLOY_* живут в Environment production, куда пускают только ветку main:
    // workflow из другой ветки их не получит (ревью PR #26)
    expect(deploy).toMatch(/^ {4}environment: production$/m);
  });

  it('reads the project path from the DEPLOY_PATH secret and grants a read-only token', () => {
    expect(deploy).toMatch(/^\s+DEPLOY_PATH: \$\{\{ secrets\.DEPLOY_PATH \}\}$/m);
    expect(deployTop('permissions')).toMatch(/^ {2}contents: read$/m);
  });
});
