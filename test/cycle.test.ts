import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runCycle } from '../src/orchestrator/cycle.js';
import { StateStore } from '../src/state/store.js';
import { RunLogger } from '../src/logging/runlog.js';
import type { RunState, WorkItem } from '../src/types.js';
import { testConfig } from './helpers.js';
const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((d) => rm(d, { recursive: true, force: true })));
});
describe('cycle state handling', () => {
  it('persists each work item and skips publishing in dry-run mode', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'noctua-cycle-'));
    dirs.push(dir);
    const config = testConfig({
      DRY_RUN: 'true',
      STATE_DIR: dir,
      RUNS_DIR: dir,
      WORKSPACE_DIR: dir,
    });
    const store = new StateStore(dir);
    const logger = new RunLogger(join(dir, 'logs'));
    const state: RunState = {
      runId: 'run-1',
      status: 'running',
      startedAt: '',
      deadline: '',
      cycle: 0,
      items: {},
      events: [],
    };
    const item: WorkItem = {
      sonarIssueKey: 'issue-1',
      rule: 'java:S1',
      type: 'BUG',
      severity: 'MAJOR',
      component: 'project:src/main/java/Thing.java',
      message: 'null',
      priorityScore: 1,
    };
    const publishAndCheck = vi.fn();
    const deps = {
      config,
      store,
      logger,
      scout: { scout: vi.fn(async () => [item]) },
      fixer: {
        prepare: vi.fn(async () => ({ branch: 'noctua/S1-key', path: dir })),
        fix: vi.fn(async () => ({
          branch: 'noctua/S1-key',
          worktree: dir,
          files: ['src/main/java/Thing.java'],
          lines: 1,
          stdout: 'ok',
          stderr: '',
        })),
      },
      gatekeeper: { publishAndCheck, closePullRequest: vi.fn() },
    } as never;
    await runCycle(state, deps);
    expect(state.items['issue-1']?.status).toBe('SKIPPED');
    expect(state.items['issue-1']?.reason).toContain('Dry run');
    expect(publishAndCheck).not.toHaveBeenCalled();
    expect((await store.load())?.items['issue-1']?.status).toBe('SKIPPED');
  });
  it('marks an item done when its pull request passes the gate', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'noctua-cycle-'));
    dirs.push(dir);
    const config = testConfig({ STATE_DIR: dir, RUNS_DIR: dir, WORKSPACE_DIR: dir });
    const store = new StateStore(dir);
    const logger = new RunLogger(join(dir, 'logs'));
    const state: RunState = {
      runId: 'run-2',
      status: 'running',
      startedAt: '',
      deadline: '',
      cycle: 0,
      items: {},
      events: [],
    };
    const item: WorkItem = {
      sonarIssueKey: 'issue-2',
      rule: 'java:S1',
      type: 'BUG',
      severity: 'MAJOR',
      component: 'project:src/main/java/Thing.java',
      message: 'null',
      priorityScore: 1,
    };
    const publishAndCheck = vi.fn(async () => ({
      status: 'OK' as const,
      prNumber: 12,
      prUrl: 'https://example.test/pr/12',
      details: 'passed',
    }));
    const deps = {
      config,
      store,
      logger,
      scout: { scout: vi.fn(async () => [item]) },
      fixer: {
        prepare: vi.fn(async () => ({ branch: 'noctua/S1-key', path: dir })),
        fix: vi.fn(async () => ({
          branch: 'noctua/S1-key',
          worktree: dir,
          files: ['src/main/java/Thing.java'],
          lines: 1,
          stdout: '',
          stderr: '',
        })),
      },
      gatekeeper: { publishAndCheck, closePullRequest: vi.fn() },
    } as never;
    await runCycle(state, deps);
    expect(state.items['issue-2']?.status).toBe('DONE');
    expect(state.items['issue-2']?.prUrl).toBe('https://example.test/pr/12');
    expect(publishAndCheck).toHaveBeenCalledOnce();
  });
  it('retries one failed gate and closes a PR when the retry also fails', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'noctua-cycle-'));
    dirs.push(dir);
    const config = testConfig({ STATE_DIR: dir, RUNS_DIR: dir, WORKSPACE_DIR: dir });
    const store = new StateStore(dir);
    const logger = new RunLogger(join(dir, 'logs'));
    const state: RunState = {
      runId: 'run-3',
      status: 'running',
      startedAt: '',
      deadline: '',
      cycle: 0,
      items: {},
      events: [],
    };
    const item: WorkItem = {
      sonarIssueKey: 'issue-3',
      rule: 'java:S1',
      type: 'BUG',
      severity: 'MAJOR',
      component: 'project:src/main/java/Thing.java',
      message: 'null',
      priorityScore: 1,
    };
    const publishAndCheck = vi.fn(async () => ({
      status: 'ERROR' as const,
      prNumber: 13,
      prUrl: 'https://example.test/pr/13',
      details: 'coverage failed',
    }));
    const closePullRequest = vi.fn(async () => undefined);
    const fixer = {
      prepare: vi.fn(async () => ({ branch: 'noctua/S1-key', path: dir })),
      fix: vi.fn(async () => ({
        branch: 'noctua/S1-key',
        worktree: dir,
        files: ['src/main/java/Thing.java'],
        lines: 1,
        stdout: '',
        stderr: '',
      })),
    };
    const deps = {
      config,
      store,
      logger,
      scout: { scout: vi.fn(async () => [item]) },
      fixer,
      gatekeeper: { publishAndCheck, closePullRequest },
    } as never;
    await runCycle(state, deps);
    expect(state.items['issue-3']?.status).toBe('FAILED');
    expect(publishAndCheck).toHaveBeenCalledTimes(2);
    expect(fixer.fix).toHaveBeenCalledTimes(2);
    expect(closePullRequest).toHaveBeenCalledWith(13);
  });
});
