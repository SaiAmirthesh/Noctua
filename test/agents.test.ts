import { afterEach, describe, expect, it, vi } from 'vitest';
import { Scout } from '../src/agents/scout.js';
import { fixPrompt } from '../src/agents/prompts.js';
import { buildReport } from '../src/report/build.js';
import { Reporter } from '../src/agents/reporter.js';
import { testConfig } from './helpers.js';
import type { RunState, WorkItem } from '../src/types.js';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((d) => rm(d, { recursive: true, force: true })));
});
const issue: WorkItem = {
  sonarIssueKey: 'A1',
  rule: 'java:S2259',
  type: 'BUG',
  severity: 'MAJOR',
  component: 'project:src/A.java',
  line: 7,
  message: 'null access',
  priorityScore: 30,
};
const run: RunState = {
  runId: 'r1',
  status: 'finished',
  startedAt: '',
  deadline: '',
  cycle: 1,
  items: {},
  events: [],
};

describe('agent handoffs', () => {
  it('Scout excludes completed issues and issues with an open Noctua PR', async () => {
    const state = {
      ...run,
      items: { A1: { item: issue, status: 'FAILED' as const, attempts: 1, updatedAt: '' } },
    };
    const sonar = {
      searchIssues: vi.fn(async () => [
        {
          key: 'A1',
          rule: 'java:S2259',
          type: 'BUG',
          severity: 'MAJOR',
          component: 'project:src/A.java',
          message: 'x',
        },
        {
          key: 'A2',
          rule: 'java:S2259',
          type: 'BUG',
          severity: 'MAJOR',
          component: 'project:src/B.java',
          message: 'y',
        },
      ]),
    };
    const github = { listOpenNoctuaIssueKeys: vi.fn(async () => new Set(['A2'])) };
    await expect(
      new Scout(sonar as never, testConfig(), github as never).scout(state),
    ).resolves.toEqual([]);
  });
  it('Fixer prompt carries issue details and retry feedback', () => {
    const prompt = fixPrompt(issue, 'Gate failed: coverage');
    expect(prompt).toContain('java:S2259');
    expect(prompt).toContain('line: 7');
    expect(prompt).toContain('Gate failed: coverage');
  });
  it('Reporter writes the HTML report and sends an HTML and text email', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'noctua-report-'));
    dirs.push(dir);
    const config = testConfig({
      RUNS_DIR: dir,
      SMTP_USER: 'user',
      SMTP_PASS: 'pass',
      MAIL_TO: 'ops@example.test',
    });
    const mailer = {
      send: vi.fn(async (_subject: string, html: string, text: string) => {
        expect(html).toContain('Noctua');
        expect(text).toContain('What went wrong');
      }),
    };
    const logger = { log: vi.fn(async () => undefined), runDir: dir };
    const reporter = new Reporter(
      config,
      { ownMainGate: vi.fn(async () => 'OK') } as never,
      mailer as never,
    );
    await reporter.report(run, logger as never);
    expect(await readFile(join(dir, 'r1', 'report.html'), 'utf8')).toContain('Noctua run r1');
    expect(mailer.send).toHaveBeenCalledOnce();
    expect(logger.log).toHaveBeenCalled();
  });
  it('Reporter keeps the report when mail delivery fails', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'noctua-report-'));
    dirs.push(dir);
    const config = testConfig({
      RUNS_DIR: dir,
      SMTP_USER: 'user',
      SMTP_PASS: 'pass',
      MAIL_TO: 'ops@example.test',
    });
    const logger = { log: vi.fn(async () => undefined), runDir: dir };
    const reporter = new Reporter(
      config,
      { ownMainGate: vi.fn(async () => 'ERROR') } as never,
      {
        send: vi.fn(async () => {
          throw new Error('smtp down');
        }),
      } as never,
    );
    await reporter.report(run, logger as never);
    expect(await readFile(join(dir, 'r1', 'report.html'), 'utf8')).toContain('What went wrong');
    expect(logger.log).toHaveBeenCalledWith('reporter', 'email failed', expect.anything());
  });
});
