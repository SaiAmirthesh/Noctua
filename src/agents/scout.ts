import type { Config } from '../config.js';
import type { RunState, WorkItem } from '../types.js';
import { SonarClient, toWorkItems } from '../integrations/sonar.js';
import { GitHubClient } from '../integrations/github.js';
export class Scout {
  constructor(
    private sonar: SonarClient,
    private config: Config,
    private github: GitHubClient,
  ) {}
  async scout(state: RunState): Promise<WorkItem[]> {
    const done = new Set(
      Object.values(state.items)
        .filter((x) => ['DONE', 'SKIPPED', 'FAILED'].includes(x.status))
        .map((x) => x.item.sonarIssueKey),
    );
    const openPrIssues = await this.github.listOpenNoctuaIssueKeys();
    return toWorkItems(await this.sonar.searchIssues(), this.config).filter(
      (item) => !done.has(item.sonarIssueKey) && !openPrIssues.has(item.sonarIssueKey),
    );
  }
}
