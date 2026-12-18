# ARCHITECTURE: NightCrew

## 1. Technology choices

| Layer | Choice | Why |
|---|---|---|
| Language | **TypeScript** on **Node.js 22.18+** | Omega is a Node framework (`@future-agi/omega-*`). |
| Agent runtime | Omega (`omega-core`, `omega-sdk`, `omega-memory`) | Required; durable, long-running agent teams. |
| Coding agent | **Tirion** CLI, headless (`tirion --prompt`) | Required; writes the fixes. |
| Code quality | **SonarQube Cloud** | Required; input and gate. |
| Target code | A separate **Java / Spring Boot** repo (any repo with Sonar issues works) | Fixes happen here, never in NightCrew's own repo. |
| Git / PRs | `simple-git` + GitHub REST via `@octokit/rest` | Branches, pushes, PRs. |
| Email | `nodemailer` (SMTP) | Morning report by email. |
| Validation | `zod` | Env and API payload validation. |
| Tests | `vitest` + lcov coverage | Needed so Sonar's "new code coverage" condition passes. |
| Lint/format | ESLint + Prettier | Keeps Sonar clean. |
| CI | GitHub Actions + SonarQube scan action | Analysis on every push/PR. |

## 2. System context

```
                         +----------------------------+
                         |  Operator (you)            |
                         |  starts run / reads email  |
                         +-------------+--------------+
                                       |
                                       v
+-------------------------------------------------------------------+
|                        NightCrew (Node + Omega)                   |
|                                                                   |
|  Orchestrator (crash-safe workflow, state on disk)                |
|    |                                                              |
|    v                                                              |
|  Scout ---> Fixer ---> Gatekeeper ---> Reporter                   |
|    |          |            |               |                      |
+----|----------|------------|---------------|----------------------+
     |          |            |               |
     v          v            v               v
 SonarQube   Tirion CLI   GitHub API      SMTP server
 Web API     (git         (branch, PR)    (morning email)
 (issues)    worktree)    SonarQube API
                          (quality gate)
```

## 3. Agents and handoffs

| Agent | Input | Output | Tools |
|---|---|---|---|
| **Scout** | cycle trigger | ranked `WorkItem[]` | `integrations/sonar.ts` |
| **Fixer** | `WorkItem` | `FixResult` (branch, diff stats) | `integrations/tirion.ts`, `git` |
| **Gatekeeper** | `FixResult` | `GateResult` (PR URL, pass/fail) | `github.ts`, `sonar.ts` |
| **Reporter** | whole run state | email and `report.html` | `mailer.ts` |

Handoffs are typed objects (see `src/types.ts`), written to the state store before the next agent starts.

## 4. Per-issue state machine (the crash-safety core)

```
PICKED -> BRANCHED -> FIXED -> PUSHED -> PR_OPENED -> GATE_CHECKED -> DONE
   |          |          |         |          |             |
   +----------+----------+---------+----------+-------------+--> SKIPPED(reason)
                                                          \--> FAILED(reason)
```

Rules:
- Every transition is persisted **before** the next side effect is attempted, and each step is **idempotent** (e.g. "create branch" checks whether it exists; "open PR" looks up an existing PR for the branch).
- On startup, the orchestrator loads `state/current-run.json`; if `status = running`, it resumes each item from its last persisted state.
- Idempotency key per item: `sonarIssueKey`. A key already `DONE`/`SKIPPED` is never reprocessed in that run.
- Writes are atomic (write to temp file, then rename).
- Omega's own checkpointing (cookbook 39) is the primary mechanism; `state/*.json` is the human-readable mirror used for the report and the demo.

## 5. Run lifecycle

```
start -> load or create run -> [cycle loop] -> finalize -> email -> exit
            cycle: scout -> (for each item, up to MAX_FIXES_PER_CYCLE)
                     fix -> push/PR -> gate -> record
                   sleep CYCLE_INTERVAL_MINUTES
            loop ends when elapsed >= RUN_DURATION_HOURS or MAX_FIXES_PER_NIGHT reached
```

A run can also be `DRY_RUN=true`: Scout and Fixer run, but nothing is pushed and no PR is opened.

## 6. Safety rails (enforced in code, not prompts)

- Issue allowlist: types (`VULNERABILITY`, `BUG`, `CODE_SMELL`) and optional rule allowlist.
- Per-fix caps: max changed files, max changed lines (`MAX_DIFF_LINES`).
- Fixer may only touch the file(s) named by the issue, plus its test.
- Never pushes to the base branch; never merges.
- Gate timeout counts as "not passed".
- One retry per item, then skip.

## 7. Folder structure (scaffold)

```
nightcrew/
├── .github/
│   └── workflows/
│       └── sonar.yml              # test + coverage + SonarQube scan
├── docs/                          # these documents
├── scripts/
│   ├── run-night.sh               # start a long run (logs to runs/)
│   ├── kill-test.sh               # pull-the-plug helper for the demo
│   └── check-env.ts               # validates .env before a run
├── src/
│   ├── index.ts                   # CLI entry: `night`, `once`, `report`
│   ├── config.ts                  # zod-validated env
│   ├── types.ts                   # WorkItem, FixResult, GateResult, RunState
│   ├── orchestrator/
│   │   ├── workflow.ts            # Omega crash-safe workflow definition
│   │   ├── cycle.ts               # one cycle: scout -> fix -> gate
│   │   └── resume.ts              # load/resume logic
│   ├── agents/
│   │   ├── scout.ts
│   │   ├── fixer.ts
│   │   ├── gatekeeper.ts
│   │   ├── reporter.ts
│   │   └── prompts.ts             # Tirion fix/retry prompt templates
│   ├── integrations/
│   │   ├── sonar.ts               # issues + quality gate (REST)
│   │   ├── github.ts              # branch/PR via Octokit
│   │   ├── git.ts                 # clone, worktree, diff stats (simple-git)
│   │   ├── tirion.ts              # spawn `tirion --prompt`, capture output
│   │   └── mailer.ts              # nodemailer wrapper
│   ├── state/
│   │   ├── store.ts               # atomic JSON read/write
│   │   └── idempotency.ts         # key helpers
│   ├── logging/
│   │   └── runlog.ts              # timestamped line + JSONL writer to runs/
│   └── report/
│       ├── build.ts               # aggregate run -> report model
│       ├── template.html.ts       # HTML email
│       └── template.text.ts       # plain-text email
├── test/
│   ├── sonar.test.ts
│   ├── store.test.ts              # atomic write + resume
│   ├── cycle.test.ts              # state machine with mocked integrations
│   ├── guards.test.ts             # diff caps, allowlist
│   └── report.test.ts
├── runs/                          # COMMITTED: run logs and reports (the 6h evidence)
│   └── .gitkeep
├── state/                         # gitignored: live checkpoint files
├── workspace/                     # gitignored: cloned target repo + worktrees
├── .env.example
├── .eslintrc.cjs
├── .gitignore
├── .prettierrc
├── package.json
├── README.md
├── sonar-project.properties
├── tsconfig.json
└── vitest.config.ts
```

## 8. Key interfaces (`src/types.ts`)

```ts
export type IssueType = 'VULNERABILITY' | 'BUG' | 'CODE_SMELL';

export interface WorkItem {
  sonarIssueKey: string;
  rule: string;               // e.g. java:S2259
  type: IssueType;
  severity: 'BLOCKER' | 'CRITICAL' | 'MAJOR' | 'MINOR' | 'INFO';
  component: string;          // file path
  line?: number;
  message: string;
  priorityScore: number;
}

export type ItemStatus =
  | 'PICKED' | 'BRANCHED' | 'FIXED' | 'PUSHED'
  | 'PR_OPENED' | 'GATE_CHECKED' | 'DONE' | 'SKIPPED' | 'FAILED';

export interface ItemState {
  item: WorkItem;
  status: ItemStatus;
  branch?: string;
  prNumber?: number;
  prUrl?: string;
  attempts: number;
  gate?: 'OK' | 'ERROR' | 'TIMEOUT';
  reason?: string;            // why skipped/failed
  updatedAt: string;          // ISO
}

export interface RunState {
  runId: string;
  status: 'running' | 'finished' | 'aborted';
  startedAt: string;
  deadline: string;
  cycle: number;
  items: Record<string, ItemState>;   // keyed by sonarIssueKey
  events: { at: string; msg: string }[]; // resume markers etc.
}
```

## 9. Integration details

### SonarQube Cloud (REST, Bearer token)
- Issues: `GET {SONAR_HOST_URL}/api/issues/search?componentKeys=<project>&organization=<org>&resolved=false&types=...&ps=100`
- Quality gate for a PR: `GET /api/qualitygates/project_status?projectKey=<project>&pullRequest=<n>`
- Analysis task status (optional): `GET /api/ce/component?component=<project>`
- Verify parameter names against the current Sonar Web API docs on Day 1.

### Tirion
- `tirion --prompt "<text>"` executed with `cwd` = the issue's git worktree. Wrapper handles timeout, captures stdout/stderr to the run log, and fails the step on non-zero exit. Confirm non-interactive/auto-approve flags with `tirion --help`.

### GitHub
- Branch name: `nightcrew/<ruleKey>-<issueKeyShort>`.
- PR body lists issue key, rule, the Sonar link, and "generated by NightCrew; needs human review".

### Email
- One message per run: subject `NightCrew report: <date> - <fixed> fixed, <needs-you> need you`.
- HTML + text alternative; also written to `runs/<runId>/report.html`.

## 10. Logging

- `runs/<runId>/run.log`: human-readable, one line per step: `2026-12-21T23:14:07+05:30 [fixer] issue=AX12 status=FIXED files=1 lines=6`.
- `runs/<runId>/events.jsonl`: machine-readable twin.
- Resume markers are explicit: `process stopped` / `resumed from step X`.
- Log files are committed after the long run as the 6h evidence.

## 11. CI / quality gate for NightCrew itself

- `sonar.yml`: checkout (full depth), setup Node 22, `npm ci`, `npm test -- --coverage`, SonarQube scan with `SONAR_TOKEN` secret.
- `sonar-project.properties` sets project/org keys, `sonar.sources=src`, `sonar.tests=test`, `sonar.javascript.lcov.reportPaths=coverage/lcov.info`.
- Keep coverage on new code high (target >= 80%) so the default gate passes.

## 12. Deployment

Single long-running Node process on a machine that does not sleep (spare laptop with sleep disabled, or a small VPS). `scripts/run-night.sh` uses `nohup` and writes to `runs/`.
