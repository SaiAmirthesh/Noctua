import type { WorkItem } from '../types.js';
export function fixPrompt(item: WorkItem, feedback?: string): string {
  return [
    `Fix this SonarQube issue with the smallest safe change.`,
    `Issue: ${item.sonarIssueKey}; rule: ${item.rule}; type: ${item.type}; severity: ${item.severity}.`,
    `File: ${item.component}; line: ${item.line ?? 'unspecified'}; message: ${item.message}`,
    'Only edit the named file and its directly relevant test. Do not edit build files, secrets, or unrelated code. Run the relevant tests and do not commit or push.',
    feedback ? `Previous quality gate feedback to address: ${feedback}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}
