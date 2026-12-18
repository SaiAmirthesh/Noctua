import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resumeRun, newRun } from '../src/orchestrator/resume.js';
import { StateStore } from '../src/state/store.js';
import { RunLogger } from '../src/logging/runlog.js';
import type { RunState } from '../src/types.js';
import type { CycleDeps } from '../src/orchestrator/cycle.js';
import { testConfig } from './helpers.js';

const shared = vi.hoisted(() => ({ runCycle: vi.fn(), reporter: vi.fn() }));
vi.mock('../src/orchestrator/workflow.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/orchestrator/workflow.js')>();
  return { ...actual, runOmegaCycle: shared.runCycle };
});
vi.mock('../src/agents/reporter.js', () => ({
  Reporter: class {
    report = shared.reporter;
    constructor(..._args: unknown[]) {}
  },
}));

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((d) => rm(d, { recursive: true, force: true })));
  vi.clearAllMocks();
});
describe('crash-safe orchestration', () => {
  it('creates a run with a fixed deadline', () => {
    const run = newRun(1);
    expect(new Date(run.deadline).getTime() - new Date(run.startedAt).getTime()).toBe(3_600_000);
  });
  it('records resume markers and closes an expired run cleanly', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'noctua-resume-'));
    dirs.push(dir);
    const config = testConfig({ STATE_DIR: dir, RUNS_DIR: dir });
    const store = new StateStore(dir);
    const state: RunState = {
      runId: 'resume-1',
      status: 'running',
      startedAt: '',
      deadline: new Date(Date.now() - 1000).toISOString(),
      cycle: 1,
      items: {},
      events: [],
    };
    await store.save(state);
    const logger = new RunLogger(join(dir, 'logs'));
    await resumeRun(config, store, logger, state);
    expect(state.status).toBe('finished');
    expect(state.events[0]?.msg).toContain('resumed from step cycle 2');
    expect(await readFile(join(dir, 'logs', 'run.log'), 'utf8')).toContain('process stopped');
  });
  it('reports a fatal workflow abort and preserves an aborted state', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'noctua-abort-'));
    dirs.push(dir);
    const config = testConfig({ STATE_DIR: dir, RUNS_DIR: dir });
    const store = new StateStore(dir);
    const state: RunState = {
      runId: 'abort-1',
      status: 'running',
      startedAt: '',
      deadline: new Date(Date.now() + 60_000).toISOString(),
      cycle: 0,
      items: {},
      events: [],
    };
    const logger = { log: vi.fn(async () => undefined), runDir: dir } as never;
    shared.runCycle.mockRejectedValueOnce(new Error('cycle broke'));
    await expect(resumeRun(config, store, logger, state)).rejects.toThrow('cycle broke');
    expect(state.status).toBe('aborted');
    expect(shared.reporter).toHaveBeenCalled();
  });
});
