import type { Config } from '../config.js';
import type { RunState, WorkItem } from '../types.js';
import { Scout } from '../agents/scout.js';
import { Fixer } from '../agents/fixer.js';
import { Gatekeeper } from '../agents/gatekeeper.js';
import { RunLogger } from '../logging/runlog.js';
import { StateStore } from '../state/store.js';
import { SonarClient } from '../integrations/sonar.js';
import { GitWorkspace } from '../integrations/git.js';
import { GitHubClient } from '../integrations/github.js';
import { timestampIST } from '../logging/time.js';

const now = () => timestampIST();
export interface CycleDeps {
  config: Config;
  store: StateStore;
  logger: RunLogger;
  scout: Scout;
  fixer: Fixer;
  gatekeeper: Gatekeeper;
}
export async function runCycle(state: RunState, deps: CycleDeps): Promise<void> {
  const cycleNumber = state.cycle + 1;
  await deps.logger.log('orchestrator', 'cycle started', { cycle: cycleNumber });
  const picks = await deps.scout.scout(state);
  for (const item of picks.slice(0, deps.config.MAX_FIXES_PER_CYCLE)) {
    const count = Object.values(state.items).filter((i) => i.status === 'DONE').length;
    if (count >= deps.config.MAX_FIXES_PER_NIGHT) break;
    let current = state.items[item.sonarIssueKey];
    if (!current) {
      current = { item, status: 'PICKED', attempts: 0, updatedAt: now() };
      state.items[item.sonarIssueKey] = current;
      await deps.store.save(state);
      await deps.logger.log('scout', 'issue picked', {
        issue: item.sonarIssueKey,
        rule: item.rule,
      });
    }
    if (['DONE', 'SKIPPED', 'FAILED'].includes(current.status)) continue;
    try {
      let fix;
      if (current.status === 'PICKED') {
        // Worktree is recreated idempotently from the stable issue branch name.
        const w = await deps.fixer.prepare(item);
        current.branch = w.branch;
        current.worktree = w.path;
        current.status = 'BRANCHED';
        current.updatedAt = now();
        await deps.store.save(state);
        await deps.logger.log('fixer', 'branch ready', {
          issue: item.sonarIssueKey,
          branch: w.branch,
        });
      }
      if (current.status === 'BRANCHED') {
        current.attempts += 1;
        await deps.store.save(state);
        fix = await deps.fixer.fix(item);
        current.branch = fix.branch;
        current.worktree = fix.worktree;
        current.status = 'FIXED';
        current.updatedAt = now();
        await deps.store.save(state);
        await deps.logger.log('fixer', 'fix completed', {
          issue: item.sonarIssueKey,
          files: fix.files.length,
          lines: fix.lines,
          stdout: fix.stdout.slice(-300),
          stderr: fix.stderr.slice(-300),
        });
      }
      if (deps.config.DRY_RUN) {
        current.status = 'SKIPPED';
        current.reason = 'Dry run: local fix created; branch was not pushed.';
        current.updatedAt = now();
        await deps.store.save(state);
        await deps.logger.log('fixer', 'dry run complete', { issue: item.sonarIssueKey });
        continue;
      }
      if (
        current.status === 'FIXED' ||
        current.status === 'PUSHED' ||
        current.status === 'PR_OPENED' ||
        current.status === 'GATE_CHECKED'
      ) {
        const maxAttempts = 2;
        while (current.attempts <= maxAttempts) {
          const result = await deps.gatekeeper.publishAndCheck(
            item,
            current.branch!,
            current.worktree!,
          );
          current.prNumber = result.prNumber;
          current.prUrl = result.prUrl;
          current.status = 'PR_OPENED';
          current.updatedAt = now();
          await deps.store.save(state);
          await deps.logger.log('gatekeeper', 'PR opened or found', {
            issue: item.sonarIssueKey,
            pr: result.prNumber,
            url: result.prUrl,
          });
          current.status = 'GATE_CHECKED';
          current.gate = result.status;
          current.updatedAt = now();
          await deps.store.save(state);
          await deps.logger.log('gatekeeper', 'quality gate checked', {
            issue: item.sonarIssueKey,
            status: result.status,
            details: result.details.slice(0, 200),
          });
          if (result.status === 'OK') {
            current.status = 'DONE';
            current.reason = undefined;
            current.updatedAt = now();
            await deps.store.save(state);
            break;
          }
          current.reason = `Quality gate ${result.status}: ${result.details}`;
          if (current.attempts >= maxAttempts) {
            current.status = 'FAILED';
            current.updatedAt = now();
            await deps.store.save(state);
            break;
          }
          current.attempts += 1;
          await deps.store.save(state);
          const retry = await deps.fixer.fix(item, result.details);
          current.branch = retry.branch;
          current.worktree = retry.worktree;
          current.status = 'FIXED';
          current.updatedAt = now();
          await deps.store.save(state);
          await deps.logger.log('fixer', 'retry completed', {
            issue: item.sonarIssueKey,
            attempt: current.attempts,
            files: retry.files.length,
            lines: retry.lines,
          });
        }
        if (current.status === 'FAILED' && current.prNumber)
          await deps.gatekeeper.closePullRequest(current.prNumber);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (current.prNumber && current.gate && current.gate !== 'OK') {
        try {
          await deps.gatekeeper.closePullRequest(current.prNumber);
          await deps.logger.log('gatekeeper', 'failed PR closed', {
            issue: item.sonarIssueKey,
            pr: current.prNumber,
          });
        } catch (closeError) {
          await deps.logger.log('gatekeeper', 'failed to close PR', {
            issue: item.sonarIssueKey,
            pr: current.prNumber,
            reason: closeError instanceof Error ? closeError.message : String(closeError),
          });
        }
      }
      current.reason = message.replace(/^SKIP_GUARD: /, '');
      current.status = message.startsWith('SKIP_GUARD:') ? 'SKIPPED' : 'FAILED';
      current.updatedAt = now();
      await deps.store.save(state);
      await deps.logger.log(
        current.status === 'SKIPPED' ? 'fixer' : 'orchestrator',
        current.status.toLowerCase(),
        { issue: item.sonarIssueKey, reason: current.reason },
      );
    }
  }
  await deps.logger.log('orchestrator', 'cycle finished', {
    cycle: cycleNumber,
    picked: picks.length,
  });
}
export function makeCycleDeps(config: Config, store: StateStore, logger: RunLogger): CycleDeps {
  const sonar = new SonarClient(config);
  const git = new GitWorkspace(config);
  const github = new GitHubClient(config);
  return {
    config,
    store,
    logger,
    scout: new Scout(sonar, config, github),
    fixer: new Fixer(config, git),
    gatekeeper: new Gatekeeper(config, git, github, sonar),
  };
}
