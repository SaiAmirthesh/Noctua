# PLAN: 18 Dec to 23 Dec 2026

Hard deadline: **Wed 23 Dec, 11:59 PM IST**. Internal target: **submit by Tue 22 Dec night** and keep the 23rd as buffer.

Critical path: **Day 4 evening: start the 6-hour run.** Everything before it must work.

| Day | Date | Theme | Exit criteria |
|---|---|---|---|
| 1 | Fri 18 Dec | Setup | Tools installed, repos created, Sonar gate green on an initial commit |
| 2 | Sat 19 Dec | Scout + Fixer | One issue fixed by Tirion on a branch from the CLI |
| 3 | Sun 20 Dec | Gatekeeper + crash safety + email | End-to-end cycle, resume test passes, email arrives |
| 4 | Mon 21 Dec | Harden + **start 6h run** | Run started by ~21:30 |
| 5 | Tue 22 Dec | Evidence, demo, submission | Everything submitted |
| 6 | Wed 23 Dec | Buffer | Only fixes; submit before 11:59 PM |

---

## Day 1: Fri 18 Dec (setup day, start now)

**Goal:** everything installed and the pipeline of tools verified.

1. **Install and verify tools (45 min)**
   - Install Tirion, then `tirion --help` and note flags for non-interactive use. Test: `tirion --prompt "Reply with OK"`.
   - `npm i -g @future-agi/omega`, `omega setup`.
   - Verify Node: `node -v` (>= 22.18).
2. **Create repos (30 min)**
   - Public `nightcrew` repo (`git init`, push).
   - Choose the target repo: a Spring Boot repo you own with real issues (or fork one).
3. **SonarQube Cloud (60 min)**
   - Import both repos. Create tokens and GitHub secrets (see `SETUP.md` 6 and 7).
   - Enable PR analysis on the target repo (CI workflow).
   - Confirm the target dashboard lists open issues.
4. **Study Omega (45 min)**
   - Read cookbook **39**, **41**, **52**. Write 10 lines in `docs/OMEGA-NOTES.md`: how to define agents, handoffs, checkpoint/resume, scheduling. Real API names go here; code must follow them.
5. **Bootstrap with Tirion (60 min)**
   - Copy the 5 docs into `nightcrew/docs/`. Open Tirion in the folder and paste the bootstrap prompt from `SETUP.md` step 4. Plan first, then build.
   - Review and commit: `chore: bootstrap project with Tirion`.
6. **First Sonar pass (30 min)**
   - Push; wait for analysis; fix issues until the gate is green (even if only scaffold + a couple of tests).
   - Record a 15-second screen capture or screenshots of Tirion building (demo footage).

**Exit:** `npm run check-env` passes; gate green on `main`; cookbook notes written.

---

## Day 2: Sat 19 Dec: Scout and Fixer

**Goal:** from a command, pick a real issue and get Tirion to fix it on a branch.

Morning (4h)
1. `config.ts` (zod), `types.ts`, `logging/runlog.ts` (timestamped lines and JSONL).
2. `integrations/sonar.ts`: `searchIssues()` and `getPrGate(prNumber)`; unit tests with mocked `fetch`.
3. `agents/scout.ts`: filter and rank (FR-01..04). Test the ranking.

Afternoon (4h)
4. `integrations/git.ts`: clone target to `workspace/`, create worktree per item, diff stats.
5. `integrations/tirion.ts`: spawn `tirion --prompt`, timeout, capture output. Verify the flag behavior from Day 1.
6. `agents/prompts.ts`: fix prompt template (issue, rule, file, line, constraints: smallest change, no unrelated edits, keep tests passing).
7. `agents/fixer.ts`: branch, Tirion, diff guards (`MAX_DIFF_LINES`, allowed files) (FR-05..08).

Evening (2h)
8. `npm run once -- --dry-run`: Scout picks, Fixer fixes one issue locally. Inspect the diff by eye.
9. Commit often; push; keep the Sonar gate green (write tests as you go for >= 80% on new code).

**Exit:** a real fix produced by Tirion on a local branch; tests green.

---

## Day 3: Sun 20 Dec: Gatekeeper, crash safety, email

**Goal:** full end-to-end cycle that survives being killed.

Morning (4h)
1. `integrations/github.ts`: push branch, create/find PR, close PR (idempotent).
2. `agents/gatekeeper.ts`: poll gate, retry once with failure feedback to Tirion, close and log on second failure (FR-09..13).
3. `state/store.ts`: atomic JSON write; `idempotency.ts`.

Afternoon (4h)
4. `orchestrator/workflow.ts` and `cycle.ts`: wire the Omega workflow per cookbook 39 with the per-item state machine from `ARCHITECTURE.md` section 4. Persist before each side effect.
5. `orchestrator/resume.ts`: load unfinished run; log `process stopped` / `resumed from <step>` (FR-19, 21).
6. Handoffs between agents logged explicitly (`[scout] -> [fixer]`).
7. **Resume test:** run `npm run once`, `kill -9` during Tirion and again right after push; restart; confirm no duplicate branch/PR.

Evening (2h)
8. `agents/reporter.ts`, `report/*`, `integrations/mailer.ts`: HTML and text email; always save `runs/<id>/report.html`. Send a real test email.
9. Tests: store, resume, cycle with mocked integrations, guards, report. Push and confirm green gate.

**Exit:** one real PR opened with a passing gate; kill/resume verified; test email received.

---

## Day 4: Mon 21 Dec: Harden and start the 6h run

**Goal:** launch the unattended run by ~21:30.

Morning (3h)
1. Run 2 to 3 live cycles (`npm run once`) and fix whatever breaks: bad prompts, flaky gate polling, diff guards too tight or loose.
2. Add the cycle loop (`night` command): `RUN_DURATION_HOURS`, `CYCLE_INTERVAL_MINUTES`, caps (FR-22, 27).
3. Make the report honest: reasons for every skip/fail, resume events, own-repo gate status.

Afternoon (3h)
4. Optional "Best tier" boost: also have the Gatekeeper read the SonarQube gate of NightCrew's own `main` and put it in the report.
5. Write README (what agents do, how to run, architecture diagram from `ARCHITECTURE.md`).
6. **Dry run of the whole thing for 30 minutes** with a short duration (`RUN_DURATION_HOURS=0.5`). Check log and email.
7. Final Sonar check: gate green on `main`.

Evening
8. Prep the machine: sleep disabled, power connected, stable network, `.env` filled, `DRY_RUN=false`.
9. Pre-flight: `npm run check-env`, `npm test`.
10. **~21:30: `./scripts/run-night.sh`.** Note the start time. Duration >= 6.5h (ends ~04:00).
11. **Pull-the-plug moment (for the demo):** screen-record while it works around ~23:30 (when an item is mid-flight): `./scripts/kill-test.sh`, wait ~10 s, `npm run night` again. Show the resume line in the log.
12. Go to sleep. Check on it only if it crashes (alerts are not necessary; resume handles it).

**Exit:** run started; kill/resume captured on video.

---

## Day 5: Tue 22 Dec: Evidence, demo, submission

Morning
1. Read the email report. Verify: duration >= 6 h, counts match PRs, "What went wrong" is honest.
2. `git add runs/ && git commit -m "chore: 6h unattended run log" && git push`. Confirm the Sonar gate stays green.
3. Review the opened PRs; merge or leave open (keep at least 5 PRs with passing gate visible).
4. If the run failed or was shorter than 6 h: start another run tonight (a second chance; this is why Day 6 is buffer).

Midday: **Demo video, 3 minutes max**

| Time | Content |
|---|---|
| 0:00 to 0:20 | Problem and one-liner |
| 0:20 to 0:50 | **Tirion building the project** (clips from Day 1 and 2, plus the Sonar gate) |
| 0:50 to 1:40 | Agents at work: Scout reads Sonar, Fixer calls Tirion, Gatekeeper reads the gate, PR |
| 1:40 to 2:15 | **Pull-the-plug test**: kill, restart, log says resumed from step X |
| 2:15 to 2:45 | **Morning report email** (open the email) and the 6h run log |
| 2:45 to 3:00 | Close: "Tirion makes the code right, Omega keeps the work going" |

Afternoon
5. Social posts (X **and** LinkedIn): say it's for the Night Shift hackathon; tag **Sonar, Future AGI, WeMakeDevs** (handles in the brief). Post before submitting.
6. **Star the Omega repo** on GitHub (HomeView draw).
7. Fill in the Tirion and Omega feedback form (what worked, what broke, what's missing; take notes during Day 1 to 4).
8. Final README check: what agents do and how to run them.

Evening: **Submit** on the WeMakeDevs project page: repo, SonarQube project link, 6h run log, demo video, feedback form, X and LinkedIn links.

**Exit:** submitted.

---

## Day 6: Wed 23 Dec: buffer

- Re-check the submission, links, public repo, passing gate, video plays.
- Only fix breakages. Nothing new.
- Must be done before **11:59 PM IST**.

---

## Daily checklist (every day)

- [ ] Commit and push at least twice
- [ ] Sonar gate green on `main`
- [ ] Notes for the feedback form (what worked, what broke, what's missing)
- [ ] Screenshots or clips for the demo

## If you fall behind

| Slip | Cut |
|---|---|
| Day 2 slips | Reduce Scout to type + severity ranking only |
| Day 3 slips | Skip the retry-with-feedback in Gatekeeper (log and skip on first failure) |
| Day 4 run is short | Run again on Day 5 night; submit on the 23rd |
| Email trouble | Keep `report.html` on disk and show the email in the demo from a test send |

Never cut: Tirion build evidence, Sonar gate on `main`, 6h log, pull-the-plug resume.
