import type { ReportModel } from './build.js';
const esc = (s: string) =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
export function htmlReport(r: ReportModel): string {
  const rows =
    r.prs
      .map(
        (p) => `<li>${esc(p.key)}: <a href="${esc(p.url)}">${esc(p.url)}</a> — ${esc(p.gate)}</li>`,
      )
      .join('') || '<li>None</li>';
  const problems =
    r.problems.map((p) => `<li>${esc(p)}</li>`).join('') || '<li>Nothing recorded.</li>';
  return `<!doctype html><html><body><h1>Noctua run ${esc(r.runId)}</h1><p>${r.picked} issues picked, ${r.fixed} fixed, ${r.skipped} skipped, ${r.failed} failed.</p><p>Noctua main quality gate: ${esc(r.ownGate)}</p><h2>Pull requests</h2><ul>${rows}</ul><h2>Resume and interruption events</h2><ul>${r.events.map((e) => `<li>${esc(e.at)} ${esc(e.msg)}</li>`).join('') || '<li>None</li>'}</ul><h2>What went wrong</h2><ul>${problems}</ul></body></html>`;
}
