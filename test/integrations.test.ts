import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GitHubClient } from '../src/integrations/github.js';
import { Mailer } from '../src/integrations/mailer.js';
import { Gatekeeper } from '../src/agents/gatekeeper.js';
import { branchForIssue } from '../src/state/idempotency.js';
import { testConfig } from './helpers.js';

const mocks = vi.hoisted(() => {
  const pulls = { list: vi.fn(), create: vi.fn(), update: vi.fn() };
  const paginate = vi.fn();
  const sendMail = vi.fn();
  const createTransport = vi.fn(() => ({ sendMail }));
  return { pulls, paginate, sendMail, createTransport };
});
vi.mock('@octokit/rest', () => ({
  Octokit: vi.fn(() => ({ pulls: mocks.pulls, paginate: mocks.paginate })),
}));
vi.mock('nodemailer', () => ({ default: { createTransport: mocks.createTransport } }));

beforeEach(() => {
  vi.clearAllMocks();
});
describe('GitHub integration', () => {
  it('reuses an existing pull request and creates only when absent', async () => {
    const client = new GitHubClient(testConfig());
    mocks.pulls.list.mockResolvedValueOnce({
      data: [{ number: 5, html_url: 'https://example.test/pr/5' }],
    });
    await expect(client.openOrFindPullRequest('noctua/a', 'title', 'body')).resolves.toEqual({
      number: 5,
      url: 'https://example.test/pr/5',
    });
    mocks.pulls.list.mockResolvedValueOnce({ data: [] });
    mocks.pulls.create.mockResolvedValueOnce({
      data: { number: 6, html_url: 'https://example.test/pr/6' },
    });
    await expect(client.openOrFindPullRequest('noctua/b', 'title', 'body')).resolves.toEqual({
      number: 6,
      url: 'https://example.test/pr/6',
    });
    expect(mocks.pulls.create).toHaveBeenCalledOnce();
  });
  it('extracts issue keys only from open Noctua PRs and closes failed PRs', async () => {
    const client = new GitHubClient(testConfig());
    mocks.paginate.mockResolvedValueOnce([
      { head: { ref: 'noctua/java-S1-a' }, body: 'Sonar issue: ISSUE-1\nRule: java:S1' },
      { head: { ref: 'human/change' }, body: 'Sonar issue: ISSUE-2' },
    ]);
    await expect(client.listOpenNoctuaIssueKeys()).resolves.toEqual(new Set(['ISSUE-1']));
    await client.closePullRequest(5);
    expect(mocks.pulls.update).toHaveBeenCalledWith({
      owner: 'owner',
      repo: 'target',
      pull_number: 5,
      state: 'closed',
    });
  });
});
describe('mailer and Gatekeeper', () => {
  it('sends both email alternatives and refuses missing SMTP credentials', async () => {
    const config = testConfig({
      SMTP_USER: 'user@example.test',
      SMTP_PASS: 'secret',
      MAIL_TO: 'to@example.test',
    });
    await new Mailer(config).send('subject', '<p>body</p>', 'body');
    expect(mocks.createTransport).toHaveBeenCalled();
    expect(mocks.sendMail).toHaveBeenCalledWith(
      expect.objectContaining({ html: '<p>body</p>', text: 'body' }),
    );
    const missing = new Mailer(testConfig());
    await expect(missing.send('s', 'h', 't')).rejects.toThrow('SMTP_USER');
  });
  it('commits, pushes, finds the PR and returns the passing gate', async () => {
    const config = testConfig({ GATE_TIMEOUT_MINUTES: '1', GATE_POLL_INTERVAL_SECONDS: '1' });
    const git = { commitChanges: vi.fn(async () => undefined), push: vi.fn(async () => undefined) };
    const github = {
      openOrFindPullRequest: vi.fn(async () => ({ number: 4, url: 'https://example.test/pr/4' })),
    };
    const sonar = { getPrGate: vi.fn(async () => ({ status: 'OK' as const, details: 'OK' })) };
    const item = {
      sonarIssueKey: 'A1',
      rule: 'java:S1',
      type: 'BUG' as const,
      severity: 'MAJOR' as const,
      component: 'p:A.java',
      message: 'null',
      priorityScore: 1,
    };
    const result = await new Gatekeeper(
      config,
      git as never,
      github as never,
      sonar as never,
    ).publishAndCheck(item, 'noctua/a', 'worktree');
    expect(result.status).toBe('OK');
    expect(git.commitChanges).toHaveBeenCalledOnce();
    expect(git.push).toHaveBeenCalledOnce();
  });
  it('builds stable, safe branch names for issue keys', () => {
    expect(branchForIssue('java:S2259', 'A-1')).toMatch(/^noctua\/java-S2259-[a-f0-9]{8}$/);
  });
});
