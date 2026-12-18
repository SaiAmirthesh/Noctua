import { describe, expect, it } from 'vitest';
import { buildReport } from '../src/report/build.js';
import { htmlReport } from '../src/report/template.html.js';
import { textReport } from '../src/report/template.text.js';
import type { RunState } from '../src/types.js';
const state: RunState = {
  runId: 'run-1',
  status: 'finished',
  startedAt: '',
  deadline: '',
  cycle: 1,
  items: {
    i1: {
      item: {
        sonarIssueKey: 'i1',
        rule: 'java:S1',
        type: 'BUG',
        severity: 'MAJOR',
        component: 'p:A.java',
        message: '<unsafe>',
        priorityScore: 1,
      },
      status: 'DONE',
      attempts: 1,
      prUrl: 'https://example.test/<unsafe>',
      gate: 'OK',
      updatedAt: '',
    },
  },
  events: [{ at: 'today', msg: 'resumed' }],
};
describe('report output', () => {
  it('includes counts, PR links, events and the required failure section', () => {
    const report = buildReport(state, 'OK');
    expect(report.fixed).toBe(1);
    expect(report.prs[0]?.url).toContain('<unsafe>');
    expect(textReport(report)).toContain('What went wrong:');
    expect(textReport(report)).toContain('resumed');
  });
  it('escapes HTML report content', () => {
    expect(htmlReport(buildReport(state, 'OK'))).toContain('&lt;unsafe&gt;');
  });
});
