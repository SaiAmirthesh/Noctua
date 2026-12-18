import type { Config } from '../config.js';
import type { Severity, WorkItem } from '../types.js';
export interface SonarIssue {
  key: string;
  rule: string;
  type: string;
  severity: string;
  component: string;
  line?: number;
  message: string;
}
const rank: Record<Severity, number> = { BLOCKER: 5, CRITICAL: 4, MAJOR: 3, MINOR: 2, INFO: 1 };
export class SonarClient {
  constructor(
    private config: Config,
    private request: typeof fetch = fetch,
  ) {}
  private async get<T>(path: string): Promise<T> {
    const url = new URL(path, this.config.SONAR_HOST_URL);
    const response = await this.request(url, {
      headers: { Authorization: `Bearer ${this.config.SONAR_TOKEN}`, Accept: 'application/json' },
    });
    if (!response.ok) throw new Error(`Sonar API ${response.status}: ${response.statusText}`);
    return response.json() as Promise<T>;
  }
  async searchIssues(): Promise<SonarIssue[]> {
    const params = new URLSearchParams({
      componentKeys: this.config.SONAR_TARGET_PROJECT_KEY,
      organization: this.config.SONAR_ORGANIZATION,
      resolved: 'false',
      types: this.config.ISSUE_TYPES,
      ps: '500',
    });
    const result = await this.get<{ issues: SonarIssue[] }>(`/api/issues/search?${params}`);
    return result.issues;
  }
  async getPrGate(prNumber: number): Promise<{ status: 'OK' | 'ERROR' | 'NONE'; details: string }> {
    const params = new URLSearchParams({
      projectKey: this.config.SONAR_TARGET_PROJECT_KEY,
      pullRequest: String(prNumber),
    });
    const result = await this.get<{
      projectStatus: {
        status: string;
        conditions?: { metricKey: string; status: string; actualValue?: string }[];
      };
    }>(`/api/qualitygates/project_status?${params}`);
    return {
      status:
        result.projectStatus.status === 'OK'
          ? 'OK'
          : result.projectStatus.status === 'ERROR'
            ? 'ERROR'
            : 'NONE',
      details: JSON.stringify(result.projectStatus.conditions ?? []),
    };
  }
  async ownMainGate(): Promise<string> {
    const params = new URLSearchParams({
      projectKey: this.config.SONAR_SELF_PROJECT_KEY,
      branch: 'main',
    });
    try {
      const res = await this.get<{ projectStatus: { status: string } }>(
        `/api/qualitygates/project_status?${params}`,
      );
      return res.projectStatus.status;
    } catch {
      return 'UNKNOWN';
    }
  }
}
export function toWorkItems(issues: SonarIssue[], config: Config): WorkItem[] {
  const types = new Set(config.ISSUE_TYPES.split(',').map((x) => x.trim()));
  const rules = config.RULE_ALLOWLIST.split(',')
    .map((x) => x.trim())
    .filter(Boolean);
  const min = rank[config.MIN_SEVERITY];
  return issues
    .filter(
      (i) =>
        types.has(i.type) &&
        i.type in { VULNERABILITY: 1, BUG: 1, CODE_SMELL: 1 } &&
        i.severity in rank &&
        rank[i.severity as Severity] >= min &&
        (!rules.length || rules.includes(i.rule)),
    )
    .map((i) => ({
      sonarIssueKey: i.key,
      rule: i.rule,
      type: i.type as WorkItem['type'],
      severity: i.severity as Severity,
      component: i.component,
      line: i.line,
      message: i.message,
      priorityScore:
        (i.type === 'VULNERABILITY' ? 100 : 0) +
        rank[i.severity as Severity] * 10 +
        (i.line ? 2 : 0),
    }))
    .sort(
      (a, b) => b.priorityScore - a.priorityScore || a.sonarIssueKey.localeCompare(b.sonarIssueKey),
    );
}
