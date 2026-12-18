import type { Config } from '../config.js';
import type { FixResult, WorkItem } from '../types.js';
import { GitWorkspace } from '../integrations/git.js';
import { runTirion } from '../integrations/tirion.js';
export function validateFixDiff(
  item: WorkItem,
  files: string[],
  lines: number,
  maxLines: number,
  maxFiles = 3,
): void {
  const issueFile = item.component.split(':').at(-1)!.replaceAll('\\', '/');
  const testName = issueFile
    .split('/')
    .at(-1)!
    .replace(/\.java$/, 'Test.java');
  const allowed = files.every(
    (file) => file === issueFile || (file.split('/').includes('test') && file.endsWith(testName)),
  );
  if (lines > maxLines)
    throw new Error(`SKIP_GUARD: diff has ${lines} changed lines (limit ${maxLines})`);
  if (files.length > maxFiles)
    throw new Error(`SKIP_GUARD: diff changes ${files.length} files (limit ${maxFiles})`);
  if (!allowed)
    throw new Error(
      `SKIP_GUARD: changes outside issue file: ${files.filter((f) => f !== issueFile).join(', ')}`,
    );
  if (!files.length) throw new Error('SKIP_GUARD: Tirion produced no changes');
}
export class Fixer {
  constructor(
    private config: Config,
    private git: GitWorkspace,
  ) {}
  async prepare(item: WorkItem): Promise<{ branch: string; path: string }> {
    return this.git.createWorktree(item);
  }
  async fix(item: WorkItem, feedback?: string): Promise<FixResult> {
    const { branch, path } = await this.git.createWorktree(item);
    const output = await runTirion(this.config, path, item, feedback);
    const diff = await this.git.diff(path);
    validateFixDiff(
      item,
      diff.files,
      diff.lines,
      this.config.MAX_DIFF_LINES,
      this.config.MAX_CHANGED_FILES,
    );
    return { branch, worktree: path, ...diff, ...output };
  }
}
