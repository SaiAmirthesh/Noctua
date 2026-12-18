import { Octokit } from '@octokit/rest';
import type { Config } from '../config.js';
export class GitHubClient {
  private octokit: Octokit;
  private owner: string;
  private repo: string;
  constructor(private config: Config) {
    this.octokit = new Octokit({ auth: config.GITHUB_TOKEN });
    const [owner, repo] = config.TARGET_REPO.split('/');
    this.owner = owner ?? '';
    this.repo = repo ?? '';
  }
  async listOpenNoctuaIssueKeys(): Promise<Set<string>> {
    const pulls = await this.octokit.paginate(this.octokit.pulls.list, {
      owner: this.owner,
      repo: this.repo,
      state: 'open',
      per_page: 100,
    });
    const keys = new Set<string>();
    for (const pr of pulls) {
      if (!pr.head.ref.startsWith('noctua/')) continue;
      const match = pr.body?.match(/Sonar issue:\s*([^\s]+)/i);
      if (match?.[1]) keys.add(match[1]);
    }
    return keys;
  }
  async openOrFindPullRequest(
    branch: string,
    title: string,
    body: string,
  ): Promise<{ number: number; url: string }> {
    const existing = await this.octokit.pulls.list({
      owner: this.owner,
      repo: this.repo,
      state: 'open',
      head: `${this.owner}:${branch}`,
      base: this.config.TARGET_BASE_BRANCH,
    });
    if (existing.data[0])
      return { number: existing.data[0].number, url: existing.data[0].html_url };
    const pr = await this.octokit.pulls.create({
      owner: this.owner,
      repo: this.repo,
      head: branch,
      base: this.config.TARGET_BASE_BRANCH,
      title,
      body,
    });
    return { number: pr.data.number, url: pr.data.html_url };
  }
  async closePullRequest(number: number): Promise<void> {
    await this.octokit.pulls.update({
      owner: this.owner,
      repo: this.repo,
      pull_number: number,
      state: 'closed',
    });
  }
}
