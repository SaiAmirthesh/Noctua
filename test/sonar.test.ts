import { describe, expect, it, vi } from 'vitest';
import { SonarClient, toWorkItems } from '../src/integrations/sonar.js';
import { testConfig } from './helpers.js';

describe('Sonar issue selection', () => {
  it('filters and ranks vulnerabilities before less severe issues', () => {
    const config = testConfig({ MIN_SEVERITY: 'MINOR', RULE_ALLOWLIST: 'java:S2259,java:S112' });
    const rows = [
      {
        key: 'a',
        rule: 'java:S112',
        type: 'CODE_SMELL',
        severity: 'MAJOR',
        component: 'p:A.java',
        message: 'broad exception',
      },
      {
        key: 'b',
        rule: 'java:S2259',
        type: 'VULNERABILITY',
        severity: 'MINOR',
        component: 'p:B.java',
        message: 'null',
      },
      {
        key: 'c',
        rule: 'java:S3333',
        type: 'BUG',
        severity: 'BLOCKER',
        component: 'p:C.java',
        message: 'excluded rule',
      },
      {
        key: 'd',
        rule: 'java:S2259',
        type: 'BUG',
        severity: 'INFO',
        component: 'p:D.java',
        message: 'too low',
      },
    ];
    expect(toWorkItems(rows, config).map((x) => x.sonarIssueKey)).toEqual(['b', 'a']);
  });
  it('uses the documented issues endpoint and bearer auth', async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const request: typeof fetch = async (input, init) => {
      calls.push({ url: String(input), init });
      return new Response(JSON.stringify({ issues: [] }), { status: 200 });
    };
    await new SonarClient(testConfig(), request).searchIssues();
    expect(calls[0]?.url).toContain('/api/issues/search?');
    expect(calls[0]?.init?.headers).toEqual({
      Authorization: 'Bearer test',
      Accept: 'application/json',
    });
  });
});
