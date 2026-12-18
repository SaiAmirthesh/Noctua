import type { RunState } from '../types.js';
export interface ReportModel {
  runId: string;
  picked: number;
  fixed: number;
  skipped: number;
  failed: number;
  prs: { url: string; gate: string; key: string }[];
  events: { at: string; msg: string }[];
  ownGate: string;
  problems: string[];
}
export function buildReport(state: RunState, ownGate: string): ReportModel {
  const items = Object.values(state.items);
  return {
    runId: state.runId,
    picked: items.length,
    fixed: items.filter((i) => i.status === 'DONE').length,
    skipped: items.filter((i) => i.status === 'SKIPPED').length,
    failed: items.filter((i) => i.status === 'FAILED').length,
    prs: items
      .filter((i) => i.prUrl)
      .map((i) => ({ url: i.prUrl!, gate: i.gate ?? 'PENDING', key: i.item.sonarIssueKey })),
    events: state.events,
    ownGate,
    problems: items
      .filter((i) => i.reason || i.status === 'FAILED')
      .map((i) => `${i.item.sonarIssueKey}: ${i.reason ?? 'failed'}`),
  };
}
