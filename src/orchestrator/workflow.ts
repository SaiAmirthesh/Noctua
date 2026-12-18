import {
  AgentWorkflowRunner,
  defineWorkflow,
  FileOmegaDurableTaskJournalStore,
  toolStep,
} from '@future-agi/omega-core';
import { createOmega, tool } from '@future-agi/omega-sdk';
import { readFile, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { writeJsonAtomic } from '../state/store.js';
import type { RunState } from '../types.js';
import { runCycle, type CycleDeps } from './cycle.js';

type Checkpoint = { phase?: string; state?: { input?: unknown }; [key: string]: unknown };
export async function runOmegaCycle(
  state: RunState,
  deps: CycleDeps,
  runDir: string,
): Promise<void> {
  const checkpointPath = `${runDir}/omega-checkpoint.json`;
  const cycleTool = tool({
    name: 'run_noctua_cycle',
    description: 'Execute one guarded Noctua issue cycle.',
    inputSchema: { runId: 'string', cycle: 'integer' },
    annotations: { idempotent: true },
    execute: async () => {
      await runCycle(state, deps);
      return { ok: true, cycle: state.cycle + 1 };
    },
  });
  const liveApp = createOmega({ tools: [cycleTool] });
  const liveWorkflow = defineWorkflow({
    id: `noctua-cycle-${state.runId}-${state.cycle + 1}`,
    name: 'Noctua issue cycle',
    steps: [
      toolStep('cycle', 'run_noctua_cycle', {
        arguments: { runId: '{{input.runId}}', cycle: '{{input.cycle}}' },
      }),
    ],
  }).workflow;
  const liveRunner = new AgentWorkflowRunner({
    runtime: liveApp.runtime,
    journal: {
      store: new FileOmegaDurableTaskJournalStore(
        resolve(deps.config.STATE_DIR, 'omega-tool-journal.jsonl'),
      ),
      runId: `noctua-${state.runId}-cycle-${state.cycle + 1}`,
    },
    onEvent: async (event) => {
      if (event.kind === 'workflow.checkpointed' && event.checkpoint)
        await writeJsonAtomic(checkpointPath, event.checkpoint);
    },
  });
  const saved = await readFile(checkpointPath, 'utf8')
    .then((s) => JSON.parse(s) as Checkpoint)
    .catch(() => undefined);
  const input = { input: { runId: state.runId, cycle: state.cycle + 1 } };
  const result =
    saved && saved.phase !== 'finished' && saved.phase !== 'failed'
      ? await liveRunner.resume(liveWorkflow, input, { checkpoint: saved as never })
      : await liveRunner.run(liveWorkflow, input);
  if (result.status === 'failed')
    throw new Error(`Omega workflow cycle failed: ${JSON.stringify(result)}`);
  state.cycle += 1;
  await deps.store.save(state);
  await unlink(checkpointPath).catch(() => undefined);
}
