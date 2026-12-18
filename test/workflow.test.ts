import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runOmegaCycle } from '../src/orchestrator/workflow.js';
import type { CycleDeps } from '../src/orchestrator/cycle.js';
import type { RunState } from '../src/types.js';
import { testConfig } from './helpers.js';

const omega = vi.hoisted(() => ({
  runners: [] as {
    options: { onEvent: (e: unknown) => Promise<void> };
    run: ReturnType<typeof vi.fn>;
    resume: ReturnType<typeof vi.fn>;
  }[],
  define: vi.fn(),
  toolStep: vi.fn(),
  tool: vi.fn(),
  createOmega: vi.fn(),
  journalStores: [] as string[],
}));
vi.mock('@future-agi/omega-core', () => ({
  AgentWorkflowRunner: class {
    options: { onEvent: (e: unknown) => Promise<void> };
    run = vi.fn(async () => {
      await this.options.onEvent({
        kind: 'workflow.checkpointed',
        checkpoint: { phase: 'finished' },
      });
      return { status: 'succeeded' };
    });
    resume = vi.fn(async () => {
      await this.options.onEvent({
        kind: 'workflow.checkpointed',
        checkpoint: { phase: 'finished' },
      });
      return { status: 'succeeded' };
    });
    constructor(options: { onEvent: (e: unknown) => Promise<void> }) {
      this.options = options;
      omega.runners.push(this);
    }
  },
  FileOmegaDurableTaskJournalStore: class {
    constructor(path: string) {
      omega.journalStores.push(path);
    }
  },
  defineWorkflow: omega.define,
  toolStep: omega.toolStep,
}));
vi.mock('@future-agi/omega-sdk', () => ({ createOmega: omega.createOmega, tool: omega.tool }));
const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((d) => rm(d, { recursive: true, force: true })));
  vi.clearAllMocks();
  omega.runners.length = 0;
  omega.journalStores.length = 0;
});
function setupOmega() {
  omega.createOmega.mockReturnValue({ runtime: {} });
  omega.tool.mockImplementation((definition) => definition);
  omega.toolStep.mockReturnValue({ id: 'cycle' });
  omega.define.mockImplementation((definition) => ({ workflow: { id: definition.id } }));
}
describe('Omega workflow checkpoint wrapper', () => {
  it('persists checkpoints and advances the cycle after success', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'noctua-omega-'));
    dirs.push(dir);
    setupOmega();
    const state: RunState = {
      runId: 'omega-1',
      status: 'running',
      startedAt: '',
      deadline: '',
      cycle: 0,
      items: {},
      events: [],
    };
    const store = { save: vi.fn(async () => undefined) };
    await runOmegaCycle(state, { store, config: testConfig({ STATE_DIR: dir }) } as unknown as CycleDeps, dir);
    expect(state.cycle).toBe(1);
    expect(store.save).toHaveBeenCalledOnce();
    expect(await readFile(join(dir, 'omega-checkpoint.json')).catch(() => '')).toBe('');
    expect(omega.runners[0]?.options).toHaveProperty('journal.runId', 'noctua-omega-1-cycle-1');
    expect(omega.journalStores[0]).toContain('omega-tool-journal.jsonl');
  });
  it('resumes a saved Omega checkpoint instead of starting the cycle again', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'noctua-omega-'));
    dirs.push(dir);
    setupOmega();
    await writeFile(
      join(dir, 'omega-checkpoint.json'),
      JSON.stringify({
        phase: 'after_superstep',
        state: { input: { runId: 'omega-2', cycle: 1 } },
      }),
    );
    const state: RunState = {
      runId: 'omega-2',
      status: 'running',
      startedAt: '',
      deadline: '',
      cycle: 0,
      items: {},
      events: [],
    };
    await runOmegaCycle(
      state,
      {
        store: { save: vi.fn(async () => undefined) },
        config: testConfig({ STATE_DIR: dir }),
      } as unknown as CycleDeps,
      dir,
    );
    expect(omega.runners[0]?.resume).toHaveBeenCalledOnce();
    expect(omega.runners[0]?.run).not.toHaveBeenCalled();
  });
});
