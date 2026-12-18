import 'dotenv/config';
import { z } from 'zod';

const bool = z.preprocess(
  (v) => (typeof v === 'string' ? v.toLowerCase() === 'true' : v),
  z.boolean(),
);
const schema = z.object({
  SONAR_HOST_URL: z.string().url().default('https://sonarcloud.io'),
  SONAR_TOKEN: z.string().min(1),
  SONAR_ORGANIZATION: z.string().min(1),
  SONAR_TARGET_PROJECT_KEY: z.string().min(1),
  SONAR_SELF_PROJECT_KEY: z.string().min(1),
  GITHUB_TOKEN: z.string().min(1),
  TARGET_REPO: z.string().regex(/^[^/]+\/[^/]+$/),
  TARGET_BASE_BRANCH: z.string().default('main'),
  SELF_REPO: z.string().default(''),
  WORKSPACE_DIR: z.string().default('./workspace'),
  STATE_DIR: z.string().default('./state'),
  RUNS_DIR: z.string().default('./runs'),
  TIRION_BIN: z.string().default('tirion'),
  TIRION_TIMEOUT_MINUTES: z.coerce.number().positive().default(15),
  OMEGA_MODEL: z.string().default('openai:gpt-4o-mini'),
  OPENAI_API_KEY: z.string().optional(),
  ANTHROPIC_API_KEY: z.string().optional(),
  LLM_API_KEY: z.string().optional(),
  RUN_DURATION_HOURS: z.coerce.number().positive().default(6.5),
  CYCLE_INTERVAL_MINUTES: z.coerce.number().positive().default(20),
  MAX_FIXES_PER_CYCLE: z.coerce.number().int().positive().default(2),
  MAX_FIXES_PER_NIGHT: z.coerce.number().int().positive().default(12),
  MAX_CHANGED_FILES: z.coerce.number().int().positive().default(3),
  MAX_DIFF_LINES: z.coerce.number().int().positive().default(80),
  ISSUE_TYPES: z.string().default('VULNERABILITY,BUG,CODE_SMELL'),
  MIN_SEVERITY: z.enum(['BLOCKER', 'CRITICAL', 'MAJOR', 'MINOR', 'INFO']).default('MINOR'),
  RULE_ALLOWLIST: z.string().default(''),
  GATE_POLL_INTERVAL_SECONDS: z.coerce.number().positive().default(30),
  GATE_TIMEOUT_MINUTES: z.coerce.number().positive().default(20),
  DRY_RUN: bool.default(false),
  SMTP_HOST: z.string().default('smtp.gmail.com'),
  SMTP_PORT: z.coerce.number().int().positive().default(465),
  SMTP_SECURE: bool.default(true),
  SMTP_USER: z.string().default(''),
  SMTP_PASS: z.string().default(''),
  MAIL_FROM: z.string().default(''),
  MAIL_TO: z.string().default(''),
});
export type Config = z.infer<typeof schema>;
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success)
    throw new Error(
      `Invalid configuration:\n${parsed.error.issues.map((i) => `- ${i.path.join('.')}: ${i.message}`).join('\n')}`,
    );
  if (
    parsed.data.SELF_REPO &&
    parsed.data.SELF_REPO.toLowerCase() === parsed.data.TARGET_REPO.toLowerCase()
  )
    throw new Error('TARGET_REPO must be separate from Noctua SELF_REPO.');
  return parsed.data;
}
