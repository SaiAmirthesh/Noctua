export type IssueType = 'VULNERABILITY' | 'BUG' | 'CODE_SMELL';
export type Severity = 'BLOCKER' | 'CRITICAL' | 'MAJOR' | 'MINOR' | 'INFO';
export interface WorkItem {
  sonarIssueKey: string;
  rule: string;
  type: IssueType;
  severity: Severity;
  component: string;
  line?: number;
  message: string;
  priorityScore: number;
  estimatedFiles?: number;
}
export type ItemStatus =
  | 'PICKED'
  | 'BRANCHED'
  | 'FIXED'
  | 'PUSHED'
  | 'PR_OPENED'
  | 'GATE_CHECKED'
  | 'DONE'
  | 'SKIPPED'
  | 'FAILED';
export interface ItemState {
  item: WorkItem;
  status: ItemStatus;
  branch?: string;
  worktree?: string;
  prNumber?: number;
  prUrl?: string;
  attempts: number;
  gate?: 'OK' | 'ERROR' | 'TIMEOUT';
  reason?: string;
  updatedAt: string;
}
export interface RunState {
  runId: string;
  status: 'running' | 'finished' | 'aborted';
  startedAt: string;
  deadline: string;
  cycle: number;
  items: Record<string, ItemState>;
  events: { at: string; msg: string }[];
}
export interface FixResult {
  branch: string;
  worktree: string;
  files: string[];
  lines: number;
  stdout: string;
  stderr: string;
}
export interface GateResult {
  status: 'OK' | 'ERROR' | 'TIMEOUT';
  prNumber: number;
  prUrl: string;
  details: string;
}
