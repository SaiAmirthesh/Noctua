# PRD: NightCrew (Tech Debt Night Crew)

> Hackathon: **Night Shift** (Sonar x Future AGI x WeMakeDevs). Built with **Tirion**, run on **Omega**.
> Submission deadline: **Wed 23 Dec 2026, 11:59 PM IST**.

---

## 1. One-liner

A small team of AI agents that, every night, reads a codebase's SonarQube issues, fixes the safe ones with Tirion, only opens a pull request when the SonarQube quality gate passes, and emails you a short, honest morning report.

## 2. Problem

Every team has a backlog of SonarQube findings (vulnerabilities, bugs, code smells) that nobody has time to fix. Existing "AI fixers" are hard to trust unattended: they can break builds, repeat work after a crash, or quietly push bad code.

## 3. Goals and non-goals

### Goals
- G1. Fix real, low-risk SonarQube issues overnight with zero human involvement.
- G2. **Trust**: nothing is proposed unless SonarQube passes it; a human approves every merge.
- G3. **Crash safety**: kill the process at any moment, restart it, and it resumes from the last saved step with no finished work repeated.
- G4. **Transparency**: a timestamped log of every step and a morning report by email that admits failures.
- G5. Satisfy every hackathon qualification rule and hit the "Best" tier of tool integration.

### Non-goals
- Auto-merging to the main branch (humans approve PRs).
- Fixing architectural or large refactoring issues (only small, safe ones).
- Supporting more than one target repo per run (v1).
- A web UI (the email and `runs/` logs are the interface).

## 4. Users

| Persona | Need |
|---|---|
| Developer / team lead (primary) | Wake up to reviewed, quality-gate-passing PRs and a clear report. |
| Hackathon judges | See both tools used deeply, a 6h+ unattended run, and the pull-the-plug test. |

## 5. Features

Each feature maps to requirement IDs in `SRS.md`.

| ID | Feature | Summary |
|---|---|---|
| F1 | **Scout agent** | Pulls open issues from the SonarQube Cloud API for the target project, filters and ranks them by severity (vulnerabilities first) and fix safety. (FR-01..FR-04) |
| F2 | **Fixer agent** | For each chosen issue, creates a branch and calls **Tirion headlessly** (`tirion --prompt`) to produce the fix. Enforces diff-size and file guards. (FR-05..FR-08) |
| F3 | **Gatekeeper agent** | Pushes the branch, opens a PR, waits for SonarQube analysis, reads the **quality gate**. Pass leads to a ready PR. Fail leads to one retry (feeding the failure back to Tirion), then close and log. (FR-09..FR-13) |
| F4 | **Reporter agent** | Builds the morning report and **emails it** (HTML + plain text), including what failed. (FR-14..FR-17) |
| F5 | **Crash-safe orchestration** | Workflow state saved to disk after every step; restart resumes. (FR-18..FR-21) |
| F6 | **Unattended long run** | Runs in repeating cycles for 6+ hours with a timestamped run log in `runs/`. (FR-22..FR-24) |
| F7 | **Safety rails** | Allowlist of issue types and rules, per-night caps, dry-run mode, never merges. (FR-25..FR-28) |

## 6. How Omega is integrated

Omega is the **runtime for the agent team**: it provides the agents, the handoffs and durable progress.

| Omega concern | How NightCrew uses it |
|---|---|
| Agent team | Four agents (Scout, Fixer, Gatekeeper, Reporter) defined with `@future-agi/omega-core` / `omega-sdk`, each with a single role. |
| Handoffs | Scout hands a prioritized work item to Fixer, Fixer to Gatekeeper, Gatekeeper to Reporter. Handoffs are explicit and logged. |
| Durable progress | Workflow checkpointing per Omega cookbook **39 (crash-safe workflow)** + `@future-agi/omega-memory` for run memory. A mirror `state/run-state.json` is kept for transparency. |
| Scheduling | Nightly/looping execution per cookbook **41 (nightly scheduled agent)**. |
| Coding agent as worker | Fixer uses the pattern in cookbook **52 (coding agent as a worker)** to delegate to Tirion. |

> Exact Omega API names must be taken from the cookbook examples while implementing (see `PLAN.md` Day 1). Do not guess them.

## 6.1 How Tirion is integrated

Tirion is used in **two** ways, which both matter for the score:

1. **Build time:** the whole project is written with Tirion (plan first, then build, SonarQube checks passing). The demo shows this.
2. **Run time:** the Fixer agent invokes `tirion --prompt "<fix instructions>"` inside a git worktree of the target repo, once per issue. Tirion's built-in quality and security checks run on what it writes.

## 6.2 How SonarQube is integrated

| Use | Detail |
|---|---|
| Gate on this repo | NightCrew's own repo is analysed on every push; gate must pass on `main` (with real code and tests, not an empty repo). |
| Input to agents | Scout reads issues via the SonarQube Cloud Web API. |
| Gate for agent output | Gatekeeper reads the PR's quality gate; nothing is surfaced unless it passes. |

This puts the project at **"Best"**: *Omega agents hand every code change to Tirion, and nothing gets merged until SonarQube passes it.*

## 7. User flow (one night)

1. 22:00 operator starts `npm run night` (or the scheduler does).
2. Cycle repeats every N minutes until the time budget (default 6.5h) is used:
   Scout lists issues, picks up to M safe ones, Fixer calls Tirion, Gatekeeper opens the PR and checks the gate.
3. Gate failures are retried once, then skipped and logged.
4. After the last cycle, Reporter emails the morning report.
5. 07:00 the developer reads the email, reviews PRs, merges the ones they trust.

If the process dies at any time, restarting `npm run night` resumes the same run.

## 8. Morning report (Best Morning Report bonus)

Plain, short, honest. Example:

```
Good morning. Here is what happened while you were asleep:

7 issues picked, 5 fixed, 2 skipped
5 PRs opened, all passing the SonarQube quality gate
2 skipped: 1 gate failed twice (S2259 null deref), 1 diff too large
03:12 AM: process stopped. 03:13 AM: resumed from step "PUSHED" of issue #4
SonarQube quality gate (this repo, main): Passed
Needs you: 5 pull requests to review (links below)
What went wrong: <honest section>
```

Delivered by email (HTML + text, links to every PR and the Sonar dashboard); a copy is saved to `runs/<run-id>/report.html`.

## 9. Success metrics

| Metric | Target |
|---|---|
| Unattended runtime | >= 6 h, log committed |
| Issues fixed with gate passing | >= 5 in the demo run |
| Duplicate work after resume | 0 |
| Resume time after kill | < 60 s |
| Own repo quality gate | Passing on `main` |
| Demo video | <= 3 min |

## 10. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Tirion CLI flags differ from assumption | Check `tirion --help` on Day 1; isolate in `integrations/tirion.ts`. |
| Target repo has too few safe issues | Pick/seed a target with real findings; widen rule allowlist. |
| SonarQube analysis slow or flaky | Poll with timeout; treat timeout as "skipped", never "passed". |
| Gate fails on our own repo (coverage on new code) | Write tests early; check gate after every push. |
| Laptop sleeps during the 6h run | Run on a spare machine/VPS; disable sleep. |
| LLM cost/rate limits | Per-night caps; small prompts; cheap model for Scout. |
| Email blocked | Use SMTP app password; always also write the report to disk. |

## 11. Scoring alignment

| Rubric item (points) | Where we earn it |
|---|---|
| Tirion + SonarQube (25) | Project built with Tirion; runtime fixes by Tirion; real code and passing gate. |
| Omega (25) | Four role-specific agents, handoffs, durable state, no repeated work, 6h+ log. |
| Tools together (20) | "Best" tier flow. |
| Real team would run it (20) | Real chore, safety rails, human approval, honest report. |
| Demo (10) | Tight 3-minute script in `PLAN.md`. |
