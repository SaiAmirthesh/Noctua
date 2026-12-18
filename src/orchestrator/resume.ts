import { randomUUID } from 'node:crypto';
import type { Config } from '../config.js';
import type { RunState } from '../types.js';
import { StateStore } from '../state/store.js';
import { RunLogger } from '../logging/runlog.js';
import { Reporter } from '../agents/reporter.js';
import { SonarClient } from '../integrations/sonar.js';
import { Mailer } from '../integrations/mailer.js';
import { makeCycleDeps } from './cycle.js';
import { runOmegaCycle } from './workflow.js';
import { timestampIST } from '../logging/time.js';

const terminal = (status: string) => ['DONE', 'SKIPPED', 'FAILED'].includes(status);
export function newRun(durationHours: number): RunState {
  const startedAt = new Date();
  return {
    runId: `${startedAt.toISOString().replace(/[:.]/g, '-')}-${randomUUID().slice(0, 8)}`,
    status: 'running',
    startedAt: startedAt.toISOString(),
    deadline: new Date(startedAt.getTime() + durationHours * 3_600_000).toISOString(),
    cycle: 0,
    items: {},
    events: [],
  };
}
export async function resumeRun(
  config: Config,
  store: StateStore,
  logger: RunLogger,
  state: RunState,
): Promise<void> {
  const unfinished = Object.values(state.items).find((item) => !terminal(item.status));
  if (state.cycle > 0 || unfinished) {
    const msg = `resumed from step ${unfinished?.status ?? `cycle ${state.cycle + 1}`}`;
    state.events.push({ at: timestampIST(), msg });
    await store.save(state);
    await logger.log('orchestrator', 'process stopped', {
      lastStep: unfinished?.status ?? `cycle ${state.cycle + 1}`,
    });
    await logger.log('orchestrator', msg, { runId: state.runId });
  }
  const deps = makeCycleDeps(config, store, logger);
  try {
    const once = process.argv.slice(2).includes('once');
    do {
      if (state.status !== 'running') break;
      if (new Date() >= new Date(state.deadline)) break;
      if (
        Object.values(state.items).filter((i) => i.status === 'DONE').length >=
        config.MAX_FIXES_PER_NIGHT
      )
        break;
      await runOmegaCycle(state, deps, `${config.RUNS_DIR}/${state.runId}`);
      await store.save(state);
      if (once) break;
      if (
        new Date() < new Date(state.deadline) &&
        Object.values(state.items).filter((i) => i.status === 'DONE').length <
          config.MAX_FIXES_PER_NIGHT
      ) {
        await new Promise((resolve) => setTimeout(resolve, config.CYCLE_INTERVAL_MINUTES * 60_000));
      }
    } while (new Date() < new Date(state.deadline));
    state.status = 'finished';
    await store.save(state);
  } catch (error) {
    state.status = 'aborted';
    state.events.push({
      at: timestampIST(),
      msg: `fatal abort: ${error instanceof Error ? error.message : String(error)}`,
    });
    await store.save(state);
    await logger.log('orchestrator', 'fatal abort', {
      error: error instanceof Error ? error.message : String(error),
    });
    const reporter = new Reporter(config, new SonarClient(config), new Mailer(config));
    await reporter.report(state, logger);
    throw error;
  }
  const reporter = new Reporter(config, new SonarClient(config), new Mailer(config));
  await reporter.report(state, logger);
}
