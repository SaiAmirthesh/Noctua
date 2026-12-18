import { mkdir, access, readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { simpleGit } from 'simple-git';
import type { Config } from '../config.js';
import type { WorkItem } from '../types.js';
import { branchForIssue } from '../state/idempotency.js';

export class GitWorkspace {
  readonly repoDir: string;
  private git;
  constructor(private config: Config) {
    this.repoDir = resolve(config.WORKSPACE_DIR, config.TARGET_REPO.split('/').at(-1)!);
    this.git = simpleGit();
  }
  async ensureClone(): Promise<void> {
    try {
      await access(join(this.repoDir, '.git'));
    } catch {
      await mkdir(dirname(this.repoDir), { recursive: true });
      await this.git.clone(`https://github.com/${this.config.TARGET_REPO}.git`, this.repoDir);
    }
  }
  branch(item: WorkItem): string {
    return branchForIssue(item.rule, item.sonarIssueKey);
  }
  async createWorktree(item: WorkItem): Promise<{ branch: string; path: string }> {
    await this.ensureClone();
    const repo = simpleGit(this.repoDir);
    await repo.fetch('origin', this.config.TARGET_BASE_BRANCH);
    const branch = this.branch(item);
    const path = resolve(this.config.WORKSPACE_DIR, 'worktrees', branch.replaceAll('/', '-'));
    try {
      await access(path);
    } catch {
      await mkdir(dirname(path), { recursive: true });
      await repo.raw([
        'worktree',
        'add',
        '-B',
        branch,
        path,
        `origin/${this.config.TARGET_BASE_BRANCH}`,
      ]);
    }
    return { branch, path };
  }
  async diff(path: string): Promise<{ files: string[]; lines: number }> {
    const git = simpleGit(path);
    const names = (await git.diff(['--name-only', 'HEAD'])).split(/\r?\n/).filter(Boolean);
    const status = await git.status();
    const allNames = [...new Set([...names, ...status.files.map((f) => f.path)])];
    const stats = await git.diff(['--numstat', 'HEAD']);
    let lines = stats
      .split(/\r?\n/)
      .filter(Boolean)
      .reduce((sum, row) => {
        const [a, d] = row.split('\t');
        return sum + (Number(a) || 0) + (Number(d) || 0);
      }, 0);
    for (const file of status.files.filter((f) => f.working_dir === '?')) {
      const contents = await readFile(resolve(path, file.path), 'utf8').catch(() => '');
      lines += contents.split(/\r?\n/).filter((line) => line.length > 0).length;
    }
    return { files: allNames, lines };
  }
  async push(path: string, branch: string): Promise<void> {
    await simpleGit(path).push('origin', branch, ['--set-upstream']);
  }
  async commitChanges(path: string, message: string): Promise<void> {
    const git = simpleGit(path);
    if ((await git.status()).files.length) {
      await git.add('-A');
      await git.commit(message);
    }
  }
  async hasChanges(path: string): Promise<boolean> {
    return (await simpleGit(path).status()).files.length > 0;
  }
}
