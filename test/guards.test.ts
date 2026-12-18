import { describe, expect, it } from 'vitest';
import { validateFixDiff } from '../src/agents/fixer.js';
const item = {
  sonarIssueKey: 'issue-1',
  rule: 'java:S2259',
  type: 'BUG' as const,
  severity: 'MAJOR' as const,
  component: 'project:src/main/java/Thing.java',
  message: 'check null',
  priorityScore: 1,
};
describe('fix diff safety rails', () => {
  it('accepts a small change in the issue file and a relevant test', () => {
    expect(() =>
      validateFixDiff(item, ['src/main/java/Thing.java', 'src/test/java/ThingTest.java'], 12, 80),
    ).not.toThrow();
  });
  it('rejects excessive and unrelated changes', () => {
    expect(() => validateFixDiff(item, ['src/main/java/Thing.java'], 81, 80)).toThrow('SKIP_GUARD');
    expect(() => validateFixDiff(item, ['pom.xml'], 3, 80)).toThrow('outside issue file');
  });
  it('rejects an empty fix', () => {
    expect(() => validateFixDiff(item, [], 0, 80)).toThrow('no changes');
  });
});
