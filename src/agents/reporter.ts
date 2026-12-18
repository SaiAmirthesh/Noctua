import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Config } from '../config.js';
import type { RunState } from '../types.js';
import { SonarClient } from '../integrations/sonar.js';
import { Mailer } from '../integrations/mailer.js';
import { buildReport } from '../report/build.js';
import { htmlReport } from '../report/template.html.js';
import { textReport } from '../report/template.text.js';
import { RunLogger } from '../logging/runlog.js';
export class Reporter {
  constructor(
    private config: Config,
    private sonar: SonarClient,
    private mailer: Mailer,
  ) {}
  async report(state: RunState, logger: RunLogger, sendEmail = true): Promise<void> {
    const model = buildReport(state, await this.sonar.ownMainGate());
    const html = htmlReport(model);
    const text = textReport(model);
    const dir = join(this.config.RUNS_DIR, state.runId);
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, 'report.html'), html, 'utf8');
    if (sendEmail && !this.config.DRY_RUN) {
      const date = new Date().toISOString().slice(0, 10);
      try {
        await this.mailer.send(
          `Noctua report: ${date} - ${model.fixed} fixed, ${model.skipped + model.failed} need you`,
          html,
          text,
        );
      } catch (error) {
        await logger.log('reporter', 'email failed', {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    await logger.log('reporter', 'report saved', { path: join(dir, 'report.html') });
  }
}
