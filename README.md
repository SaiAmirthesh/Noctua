<h1 align="center">Noctua</h1>

<p align="center"><em>Minerva's owl takes flight at dusk. So does your tech debt backlog.</em></p>

<p align="center">
  <a href="https://sonarcloud.io/summary/new_code?id=SaiAmirthesh_Noctua"><img alt="Quality Gate Status" src="https://sonarcloud.io/api/project_badges/measure?project=SaiAmirthesh_Noctua&metric=alert_status"></a>
  <img alt="Node" src="https://img.shields.io/badge/node-%3E%3D22.18-339933">
  <img alt="Built with Tirion" src="https://img.shields.io/badge/built%20with-Tirion-blue">
  <img alt="Runs on Omega" src="https://img.shields.io/badge/runs%20on-Omega-purple">
</p>

Noctua is a small crew of AI agents that works the night shift on your codebase. While you sleep it reads your open **SonarQube** issues, picks the safe ones, has **Tirion** fix them on separate branches, and opens a pull request **only if the SonarQube quality gate passes**. In the morning you get an honest email: what was fixed, what was skipped, what broke, and what needs you.

It never merges anything. A human approves every change.

> Built for the **Night Shift** hackathon (Sonar x Future AGI x WeMakeDevs). Written with **Tirion**, run on **Omega**.

---

## Why "Noctua"?

_Noctua_ is Latin for "night owl", the bird of Athena/Minerva. Hegel wrote that the owl of Minerva spreads its wings only with the falling of dusk. Noctua does its work when the day's work is over, and it sees in the dark so you can sleep.

## What it does

Every cycle through the night:

1. **Scout** pulls unresolved issues from SonarQube Cloud, filters and ranks them (vulnerabilities first, then by severity and how simple the fix looks).
2. **Fixer** creates a branch, then calls `tirion --prompt` in an isolated git worktree to produce a minimal fix. Diff-size and file guards reject anything too big or off-target.
3. **Gatekeeper** pushes the branch, opens a PR, waits for SonarQube's verdict and reads the quality gate. Pass: PR stays open for review. Fail: one retry with the failure fed back to Tirion, then the PR is closed and the reason logged.
4. **Reporter** emails you the morning report and saves a copy to `runs/<run-id>/report.html`.

```
            +-------+     +-------+     +------------+     +----------+
 Sonar ---> | Scout | --> | Fixer | --> | Gatekeeper | --> | Reporter | ---> email
 issues     +-------+     +---+---+     +-----+------+     +----------+
                              |               |
                            Tirion        GitHub PR +
                          (git worktree)  SonarQube quality gate
```

## Trust model

- **Nothing is proposed unless SonarQube passes it.** The gate is checked on every PR; timeouts count as failures.
- **Humans merge.** Noctua never pushes to the base branch and never merges.
- **Small, targeted changes only.** Caps on changed lines and files, issue-type and rule allowlists, per-cycle and per-night limits.
- **Crash-safe.** State is saved to disk after every step. Kill the process at any moment, start it again, and it resumes where it stopped without redoing finished work.
- **Auditable.** Every step is a timestamped line in `runs/`.

## How the two tools fit together

|               | Role                                                                                               |
| ------------- | -------------------------------------------------------------------------------------------------- |
| **Tirion**    | Writes this project, and at runtime is the coding agent the Fixer calls for every fix.             |
| **Omega**     | Runs the four agents, hands work between them and saves progress so restarts resume.               |
| **SonarQube** | Supplies the work (issues) and judges the result (quality gate), and also gates Noctua's own repo. |

Tirion makes sure the code is right, Omega makes sure the work keeps going, and SonarQube decides what gets through.

## Quickstart

Requirements: Node.js >= 22.18, git, [Tirion](https://github.com/tirioncode/tirion), the Omega CLI, a SonarQube Cloud account, a GitHub token and an SMTP account.

```bash
git clone https://github.com/YOUR_USER/noctua.git
cd noctua
npm install

cp .env.example .env        # fill in tokens, target repo, SMTP
npm run check-env           # validates your config

npm run once -- --dry-run   # one cycle, nothing pushed
npm run once                # one real cycle
npm run night               # the full overnight run
```

Full instructions are in [`docs/SETUP.md`](docs/SETUP.md).

## Configuration

Everything is set through environment variables (see [`.env.example`](.env.example)).

| Variable                                                        | Purpose                                 |
| --------------------------------------------------------------- | --------------------------------------- |
| `SONAR_TOKEN`, `SONAR_ORGANIZATION`, `SONAR_TARGET_PROJECT_KEY` | Where issues come from                  |
| `GITHUB_TOKEN`, `TARGET_REPO`, `TARGET_BASE_BRANCH`             | Repo Noctua fixes and opens PRs against |
| `RUN_DURATION_HOURS`, `CYCLE_INTERVAL_MINUTES`                  | How long and how often it works         |
| `MAX_FIXES_PER_CYCLE`, `MAX_FIXES_PER_NIGHT`, `MAX_DIFF_LINES`  | Safety caps                             |
| `MAX_CHANGED_FILES`                                            | Maximum files changed by one fix        |
| `ISSUE_TYPES`, `MIN_SEVERITY`, `RULE_ALLOWLIST`                 | What counts as "safe to fix"            |
| `SMTP_*`, `MAIL_FROM`, `MAIL_TO`                                | Morning report email                    |
| `DRY_RUN`                                                       | Fix locally, push nothing               |

## Pull the plug

```bash
npm run night
# ...while an issue is mid-flight:
./scripts/kill-test.sh      # kill -9
npm run night               # run again
```

The log shows the interruption and the resume, and no duplicate branch or PR is created:

```
2026-12-21T23:31:08+05:30 [fixer]       issue=AZ91 status=FIXED files=1 lines=6
2026-12-21T23:31:09+05:30 [orchestrator] process stopped
2026-12-21T23:31:41+05:30 [orchestrator] resumed run <run-id>, item AZ91 from step FIXED
2026-12-21T23:31:44+05:30 [gatekeeper]  issue=AZ91 status=PUSHED branch=noctua/S2259-AZ91
```

_(Illustrative. Real logs are in [`runs/`](runs/).)_

## The morning report

```
Good morning. Here is what happened while you were asleep:

7 issues picked, 5 fixed, 2 skipped
5 PRs opened, all passing the SonarQube quality gate
Skipped: 1 gate failed twice (S2259), 1 diff too large
23:31: the process stopped. 23:31: picked up again from step FIXED of issue AZ91
Noctua's own quality gate (main): Passed
Needs you: 5 pull requests to review

What went wrong: <the honest part, always included>
```

## Project structure

```
src/
  agents/          scout, fixer, gatekeeper, reporter, prompts
  orchestrator/    Omega workflow, cycle loop, resume logic
  integrations/    sonar, github, git, tirion, mailer
  state/           atomic checkpoint store
  logging/         timestamped run log
  report/          email templates
test/              unit tests (vitest)
runs/              run logs and reports from real overnight runs
docs/              PRD, SRS, architecture, plan, setup
```

## Evidence

- Quality gate: [SonarQube Cloud project](https://sonarcloud.io/summary/new_code?id=SaiAmirthesh_Noctua)
- 6h+ unattended run log: [`runs/`](runs/)
- Demo video: _add link_

## Roadmap

- More chores for the same crew: dependency updates, flaky tests, docs drift.
- Multiple target repos per run.
- Optional dashboard alongside the email.

## License

MIT. See [LICENSE](LICENSE.md).

## Acknowledgements

[Tirion](https://github.com/tirioncode/tirion) by Sonar, [Omega](https://github.com/future-agi/omega) by Future AGI, [SonarQube Cloud](https://sonarcloud.io), and WeMakeDevs for the Night Shift hackathon.
