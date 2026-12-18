import { loadConfig } from '../src/config.js';
export function testConfig(overrides: Record<string, string> = {}) {
  return loadConfig({
    SONAR_TOKEN: 'test',
    SONAR_ORGANIZATION: 'org',
    SONAR_TARGET_PROJECT_KEY: 'org_target',
    SONAR_SELF_PROJECT_KEY: 'org_noctua',
    GITHUB_TOKEN: 'token',
    TARGET_REPO: 'owner/target',
    WORKSPACE_DIR: './workspace',
    STATE_DIR: './state',
    RUNS_DIR: './runs',
    ...overrides,
  });
}
