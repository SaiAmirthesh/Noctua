# Software Requirements Specification (SRS): NightCrew

Version 1.0 | Date: 18 Dec 2026 | Status: Draft for hackathon build

## 1. Introduction

### 1.1 Purpose
Defines the functional and non-functional requirements of NightCrew, an overnight multi-agent system that fixes SonarQube issues using Tirion on Omega and reports by email.

### 1.2 Scope
NightCrew reads issues of one target GitHub repository from SonarQube Cloud, fixes eligible issues on separate branches using Tirion, opens pull requests whose SonarQube quality gate passes, and emails a morning report. It never merges code.

### 1.3 Definitions
| Term | Meaning |
|---|---|
| Omega | Future AGI's open-source framework for long-running agent teams |
| Tirion | Sonar's coding agent CLI |
| Quality gate | SonarQube pass/fail verdict on a PR's new code |
| Work item | One SonarQube issue selected for fixing |
| Run | One overnight execution identified by `runId` |
| Cycle | One Scout-to-Gatekeeper pass within a run |
| Target repo | The repository whose issues are fixed |

### 1.4 References
Hackathon brief (Night Shift), Omega docs and cookbook (39, 41, 52), SonarQube Cloud Web API docs, Tirion docs.

## 2. Overall description

### 2.1 Product perspective
Standalone Node.js CLI process using external services: SonarQube Cloud, GitHub, SMTP, an LLM provider (via Omega) and the local Tirion CLI.

### 2.2 User classes
Operator/developer (starts runs, reviews PRs and email). No end-user UI.

### 2.3 Operating environment
Node.js >= 22.18; Linux/macOS/Windows with git and Tirion installed; internet access; machine that stays awake for 6+ hours.

### 2.4 Constraints
- Must be built with Tirion and run on Omega (hackathon rule).
- Public GitHub repo started during the hackathon; passing SonarQube gate on `main`.
- Never install packages from the `@omega` npm scope.
- Submission by 23 Dec 2026, 11:59 PM IST.

### 2.5 Assumptions
- Target repo is analysed by SonarQube Cloud including PR analysis.
- Tirion supports non-interactive use via `--prompt`.
- Required API tokens are available.

## 3. Functional requirements

### 3.1 Scout
| ID | Requirement |
|---|---|
| FR-01 | The system shall fetch unresolved issues for the target project from the SonarQube Cloud API at the start of each cycle. |
| FR-02 | The system shall filter issues by configured types, severities and optional rule allowlist. |
| FR-03 | The system shall rank issues with vulnerabilities first, then by severity, then by estimated fix simplicity (single file, single line). |
| FR-04 | The system shall exclude issues already `DONE`, `SKIPPED` or `FAILED` in the current run, and issues with an open NightCrew PR. |

### 3.2 Fixer
| ID | Requirement |
|---|---|
| FR-05 | The system shall create a dedicated branch per work item from the up-to-date base branch. |
| FR-06 | The system shall invoke Tirion non-interactively in that branch's worktree with a prompt containing the issue key, rule, file, line and message. |
| FR-07 | The system shall reject a fix whose diff exceeds `MAX_DIFF_LINES` or touches files outside the allowed set, and mark the item `SKIPPED` with a reason. |
| FR-08 | The system shall enforce a per-invocation Tirion timeout and record stdout/stderr in the run log. |

### 3.3 Gatekeeper
| ID | Requirement |
|---|---|
| FR-09 | The system shall push the fix branch and open a pull request against the base branch (or find an existing PR for the branch). |
| FR-10 | The system shall poll the SonarQube quality gate for the PR until a verdict or `GATE_TIMEOUT_MINUTES`. |
| FR-11 | If the gate is `OK`, the system shall mark the item `DONE` and keep the PR open for human review. |
| FR-12 | If the gate is `ERROR` or times out, the system shall retry once by sending the failure details back to Tirion on the same branch; if it fails again, it shall close the PR, mark the item `FAILED` and log the reason. |
| FR-13 | The system shall never merge a pull request or push to the base branch. |

### 3.4 Reporter
| ID | Requirement |
|---|---|
| FR-14 | The system shall generate a report at run end (and on fatal abort) summarizing issues picked, fixed, skipped and failed. |
| FR-15 | The report shall include links to every PR, the SonarQube gate status of NightCrew's own `main`, any process interruption and resume events, and a "What went wrong" section. |
| FR-16 | The system shall send the report by email via SMTP in HTML with a plain-text alternative. |
| FR-17 | The system shall always save the report to `runs/<runId>/report.html`, even if email sending fails. |

### 3.5 Orchestration and crash safety
| ID | Requirement |
|---|---|
| FR-18 | The system shall persist run and per-item state to disk after every state transition, using atomic writes. |
| FR-19 | On startup the system shall detect an unfinished run and resume it without redoing completed steps. |
| FR-20 | Every side-effecting step (branch, push, PR, email) shall be idempotent. |
| FR-21 | The system shall log a `process stopped` / `resumed from <step>` event on resume. |

### 3.6 Long-run operation
| ID | Requirement |
|---|---|
| FR-22 | The system shall execute repeated cycles until `RUN_DURATION_HOURS` has elapsed or `MAX_FIXES_PER_NIGHT` is reached. |
| FR-23 | The system shall write a timestamped log line for every step to `runs/<runId>/run.log` and a JSONL event stream. |
| FR-24 | The system shall run without human input for the entire run. |

### 3.7 Safety and configuration
| ID | Requirement |
|---|---|
| FR-25 | The system shall support `DRY_RUN`, in which nothing is pushed and no PR or email-to-others is produced. |
| FR-26 | The system shall validate all configuration at startup and refuse to run with missing required values. |
| FR-27 | The system shall limit fixes per cycle and per night. |
| FR-28 | The system shall keep secrets only in environment variables and never log them. |

## 4. Non-functional requirements

| ID | Category | Requirement |
|---|---|---|
| NFR-01 | Reliability | After a kill at any point, a restart resumes within 60 seconds and produces no duplicate branch, PR or email. |
| NFR-02 | Reliability | A failure in one work item shall not stop the run; the item is marked failed and the next is processed. |
| NFR-03 | Safety | No code reaches the base branch without human approval. |
| NFR-04 | Observability | Every state transition appears in the run log with an ISO-8601 timestamp (IST offset). |
| NFR-05 | Quality | NightCrew's own repo shall pass its SonarQube quality gate on `main`, with unit-test coverage on new code >= 80%. |
| NFR-06 | Performance | Scout shall complete in < 30 s for up to 500 issues. |
| NFR-07 | Cost | LLM and Tirion usage is bounded by per-night caps. |
| NFR-08 | Portability | Runs on Node >= 22.18 on macOS, Linux or Windows. |
| NFR-09 | Security | Tokens are least-privilege (repo-scoped GitHub token, read-only Sonar token where possible). |
| NFR-10 | Usability | `SETUP.md` steps reproduce a working install in < 30 minutes. |
| NFR-11 | Maintainability | Integrations are isolated behind modules so mocks can replace them in tests. |

## 5. External interfaces

| Interface | Protocol | Purpose |
|---|---|---|
| SonarQube Cloud Web API | HTTPS REST, Bearer token | Issues, quality gate |
| GitHub REST API | HTTPS, token | Branches, PRs |
| Tirion CLI | Local process | Generate fixes |
| Omega packages | In-process library | Agents, workflow, memory |
| SMTP | TLS | Email report |
| Filesystem | Local | `state/`, `runs/`, `workspace/` |

## 6. Data requirements

| Data | Location | Retention |
|---|---|---|
| Run state | `state/current-run.json` | Until run finished (gitignored) |
| Run log | `runs/<runId>/run.log`, `events.jsonl` | Committed |
| Report | `runs/<runId>/report.html` | Committed |
| Target repo clone | `workspace/` | Gitignored |

## 7. Hackathon qualification traceability

| Rule | Requirement(s) |
|---|---|
| Built with Tirion | Build process (`PLAN.md`), FR-06 |
| Repo connected to SonarQube, gate passing on `main` | NFR-05 |
| Agents run on Omega, 6+ hours with log | FR-22..FR-24 |
| Pull-the-plug test | FR-18..FR-21, NFR-01 |
| Demo <= 3 min | `PLAN.md` demo script |
| Feedback form | `PLAN.md` Day 6 |

## 8. Acceptance criteria

1. A full run of >= 6 hours completes with a committed log.
2. At least 5 PRs are opened, each with a passing gate.
3. Killing the process mid-item and restarting resumes with zero duplicated PRs or branches.
4. The email arrives with correct counts, PR links and a "What went wrong" section.
5. NightCrew's own SonarQube gate is green on `main`.
