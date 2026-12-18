import 'dotenv/config';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { loadConfig } from './config.js';
import { StateStore } from './state/store.js';
import { RunLogger } from './logging/runlog.js';
import { newRun, resumeRun } from './orchestrator/resume.js';
import { Reporter } from './agents/reporter.js';
import { Mailer } from './integrations/mailer.js';
import { SonarClient } from './integrations/sonar.js';

async function main(): Promise<void> {
  const command = process.argv[2] ?? 'once';
  const config = loadConfig();
  if (process.argv.includes('--dry-run')) config.DRY_RUN = true;
  const store = new StateStore(resolve(config.STATE_DIR));
  await mkdir(config.RUNS_DIR, { recursive: true });
  const existing = await store.load();
  if (command === 'report') {
    if (!existing) throw new Error('No saved run is available to report.');
    const logger = new RunLogger(resolve(config.RUNS_DIR, existing.runId), [
      config.SONAR_TOKEN,
      config.GITHUB_TOKEN,
      config.SMTP_PASS,
      config.LLM_API_KEY ?? '',
      config.OPENAI_API_KEY ?? '',
      config.ANTHROPIC_API_KEY ?? '',
    ]);
    await new Reporter(config, new SonarClient(config), new Mailer(config)).report(
      existing,
      logger,
      true,
    );
    return;
  }
  if (!['once', 'night'].includes(command))
    throw new Error(`Unknown command: ${command}. Use once, night, or report.`);
  const state = existing?.status === 'running' ? existing : newRun(config.RUN_DURATION_HOURS);
  const logger = new RunLogger(resolve(config.RUNS_DIR, state.runId), [
    config.SONAR_TOKEN,
    config.GITHUB_TOKEN,
    config.SMTP_PASS,
    config.LLM_API_KEY ?? '',
    config.OPENAI_API_KEY ?? '',
    config.ANTHROPIC_API_KEY ?? '',
  ]);
  await mkdir(logger.runDir, { recursive: true });
  await new StateStore(resolve(config.STATE_DIR)).save(state);
  await logger.log('orchestrator', state.cycle ? 'resuming run' : 'run started', {
    runId: state.runId,
    command,
    deadline: state.deadline,
    dryRun: config.DRY_RUN,
  });
  await resumeRun(config, store, logger, state);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
