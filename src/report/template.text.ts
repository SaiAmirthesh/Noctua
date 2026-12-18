import type { ReportModel } from './build.js';
export function textReport(r: ReportModel): string {
  return [
    `Noctua run ${r.runId}`,
    `${r.picked} issues picked, ${r.fixed} fixed, ${r.skipped} skipped, ${r.failed} failed`,
    `Noctua main quality gate: ${r.ownGate}`,
    '',
    'Pull requests:',
    ...(r.prs.length ? r.prs.map((p) => `- ${p.key}: ${p.url} [${p.gate}]`) : ['- None']),
    '',
    'Resume / interruption events:',
    ...(r.events.length ? r.events.map((e) => `- ${e.at}: ${e.msg}`) : ['- None']),
    '',
    'What went wrong:',
    ...(r.problems.length ? r.problems.map((p) => `- ${p}`) : ['- Nothing recorded.']),
  ].join('\n');
}
