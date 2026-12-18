# SETUP: NightCrew

Target time: ~30 minutes. Commands are for macOS/Linux; Windows notes are included where they differ.

## 0. Prerequisites

| Need | Check |
|---|---|
| Node.js >= 22.18 | `node -v` |
| git | `git --version` |
| GitHub account + a **public** repo for NightCrew | github.com |
| SonarQube Cloud account (sign in with GitHub, free for public repos) | sonarcloud.io |
| Tirion installed | `tirion --version` |
| An LLM provider key for Omega | whichever you pick in `omega setup` |
| SMTP account for email (Gmail with an app password works) | see step 7 |
| A machine that will not sleep for 6+ hours | disable sleep |

## 1. Install Tirion

Easiest: download the desktop app from the Tirion site. Terminal install (macOS/Linux):

```bash
curl -fsSL https://raw.githubusercontent.com/tirioncode/tirion/main/install.sh | sh
tirion --help        # note the flags for non-interactive / auto-approve use
```

Open Tirion once and pick a model (API key, ChatGPT/Copilot sign-in, or local Ollama).
On Windows use the PowerShell command from the Tirion site.

## 2. Install Omega CLI

```bash
npm i -g @future-agi/omega
omega setup                 # connect your model provider
```

## 3. Create the project folder and repo

```bash
mkdir nightcrew && cd nightcrew
git init -b main
gh repo create nightcrew --public --source=. --remote=origin   # or create on github.com and add remote
```

## 4. Bootstrap with Tirion (this counts as "built with Tirion")

Open **Tirion in the empty folder** and paste:

```text
Create a new Node.js + TypeScript project called nightcrew for an Omega agent team. Install @future-agi/omega-core, @future-agi/omega-sdk and @future-agi/omega-memory from npm (never install anything from the @omega scope). Use github.com/future-agi/omega as the reference, especially examples/cookbook/39-crash-safe-workflow, examples/cookbook/41-nightly-scheduled-agent and the coding-agent-as-worker recipe (52). Follow docs/ARCHITECTURE.md exactly for folder structure and docs/SRS.md for requirements. Build four agents (Scout, Fixer, Gatekeeper, Reporter): Scout reads SonarQube Cloud issues, Fixer calls `tirion --prompt` in a git worktree of a target repo, Gatekeeper opens a PR and checks the SonarQube quality gate, Reporter emails a morning report with nodemailer. Save progress to disk so a restarted process resumes from its last saved step, and write a timestamped log of every step to a runs/ folder. Add vitest tests with coverage, a README with setup steps and a .env.example. Plan first, then build, and keep the SonarQube checks passing.
```

Copy the five docs into `docs/` first so Tirion can read them:

```bash
mkdir -p docs && cp /path/to/downloaded/*.md docs/
```

## 5. Dependencies (if not already added by Tirion)

```bash
npm init -y
npm install @future-agi/omega-core @future-agi/omega-sdk @future-agi/omega-memory
npm install @octokit/rest simple-git nodemailer zod dotenv
npm install -D typescript tsx vitest @vitest/coverage-v8 @types/node @types/nodemailer eslint prettier
```

Useful `package.json` scripts:

```json
{
  "scripts": {
    "build": "tsc -p .",
    "check-env": "tsx scripts/check-env.ts",
    "once": "tsx src/index.ts once",
    "night": "tsx src/index.ts night",
    "report": "tsx src/index.ts report",
    "test": "vitest run --coverage",
    "lint": "eslint ."
  }
}
```

## 6. SonarQube Cloud

1. Sonar Cloud: **+ > Analyze new project**, import `nightcrew`. Note the **organization key** and **project key**.
2. Generate a token: *My Account > Security > Generate Token*. Save as `SONAR_TOKEN`.
3. Add the token as a GitHub repo secret: *Settings > Secrets and variables > Actions > New secret* named `SONAR_TOKEN`.
4. Add `sonar-project.properties`:

```properties
sonar.organization=<your-org-key>
sonar.projectKey=<your-org-key>_nightcrew
sonar.sources=src
sonar.tests=test
sonar.javascript.lcov.reportPaths=coverage/lcov.info
sonar.coverage.exclusions=src/index.ts,scripts/**
```

5. Add `.github/workflows/sonar.yml`:

```yaml
name: sonar
on:
  push:
    branches: [main]
  pull_request:
    types: [opened, synchronize, reopened]
jobs:
  analyze:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npm ci
      - run: npm test
      - uses: SonarSource/sonarqube-scan-action@v5   # check Marketplace for the latest version
        env:
          SONAR_TOKEN: ${{ secrets.SONAR_TOKEN }}
```

If you use CI analysis, turn **off** "Automatic Analysis" in the Sonar project settings.

6. Push and confirm the quality gate is green on `main`. Fix gate failures now, not on the last day.

## 7. The target repo (the code NightCrew fixes)

Use a separate repo, ideally a Spring Boot project you own with real SonarQube findings.

1. Import it into SonarQube Cloud too and enable **PR analysis** (CI workflow like step 6, with its own `SONAR_TOKEN` secret and `sonar-project.properties`).
2. Note its project key (`SONAR_TARGET_PROJECT_KEY`) and `owner/name` (`TARGET_REPO`).
3. Confirm the Sonar dashboard lists open issues (vulnerabilities, bugs, code smells).
4. Create a GitHub **fine-grained token** with Contents: read/write and Pull requests: read/write on the target repo only.

## 8. Email (SMTP)

Gmail example:
1. Enable 2-step verification on the Google account.
2. Create an **App password** (Google Account > Security > App passwords).
3. Use `smtp.gmail.com`, port `465` (secure) or `587`, user = your address, pass = the app password.

Any SMTP provider works. The report is also always saved to `runs/<runId>/report.html`.

## 9. Configure environment

```bash
cp .env.example .env
# edit .env, never commit it
npm run check-env
```

`.gitignore` must contain:

```gitignore
node_modules/
.env
state/
workspace/
coverage/
dist/
```

(`runs/` is **not** ignored. Those logs are your 6-hour evidence.)

### .env.example

```dotenv
# ---------- SonarQube Cloud ----------
SONAR_HOST_URL=https://sonarcloud.io
SONAR_TOKEN=your_sonar_token
SONAR_ORGANIZATION=your-org-key
# project whose issues will be FIXED (the target repo's project)
SONAR_TARGET_PROJECT_KEY=your-org_target-repo
# NightCrew's own project (shown as a gate status in the report)
SONAR_SELF_PROJECT_KEY=your-org_nightcrew

# ---------- GitHub ----------
GITHUB_TOKEN=ghp_or_fine_grained_token
TARGET_REPO=owner/target-repo
TARGET_BASE_BRANCH=main
SELF_REPO=owner/nightcrew

# ---------- Local paths ----------
WORKSPACE_DIR=./workspace
STATE_DIR=./state
RUNS_DIR=./runs

# ---------- Tirion ----------
TIRION_BIN=tirion
TIRION_TIMEOUT_MINUTES=15

# ---------- LLM for Omega (use what `omega setup` configured) ----------
# e.g. OPENAI_API_KEY=... or ANTHROPIC_API_KEY=...
LLM_API_KEY=

# ---------- Run behaviour ----------
RUN_DURATION_HOURS=6.5
CYCLE_INTERVAL_MINUTES=20
MAX_FIXES_PER_CYCLE=2
MAX_FIXES_PER_NIGHT=12
MAX_DIFF_LINES=80
ISSUE_TYPES=VULNERABILITY,BUG,CODE_SMELL
MIN_SEVERITY=MINOR
RULE_ALLOWLIST=
GATE_POLL_INTERVAL_SECONDS=30
GATE_TIMEOUT_MINUTES=20
DRY_RUN=false

# ---------- Email ----------
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=you@example.com
SMTP_PASS=your_app_password
MAIL_FROM="NightCrew <you@example.com>"
MAIL_TO=you@example.com
```

## 10. Verify the pieces one at a time

```bash
npm run check-env                    # env valid
tirion --prompt "Reply with the word OK"   # Tirion headless works
npm run once -- --dry-run            # one cycle, nothing pushed
npm run once                         # one real cycle: expect a PR + gate result
npm run report                       # sends a test email from the last run
npm test                             # unit tests + coverage
```

## 11. Start the night shift

```bash
chmod +x scripts/run-night.sh scripts/kill-test.sh
./scripts/run-night.sh
```

`scripts/run-night.sh`:

```bash
#!/usr/bin/env bash
set -euo pipefail
mkdir -p runs
nohup npm run night >> "runs/night-$(date +%Y%m%d-%H%M).out" 2>&1 &
echo "started pid $!"
```

Keep the machine awake: macOS `caffeinate -dimsu &`; Linux `systemd-inhibit --what=sleep sleep infinity &`; Windows set power plan to never sleep.

## 12. Pull-the-plug test (for the demo)

While an item is mid-flight (watch `tail -f runs/<runId>/run.log`):

```bash
./scripts/kill-test.sh        # kill -9 the node process
npm run night                 # restart
```

`scripts/kill-test.sh`:

```bash
#!/usr/bin/env bash
pkill -9 -f "src/index.ts night" && echo "killed"
```

Expected: log shows `process stopped` then `resumed from <step>`; no duplicate branch or PR for the item.

## 13. Commit run evidence

```bash
git add runs/
git commit -m "chore: add 6h unattended run log"
git push
```

## 14. Troubleshooting

| Symptom | Fix |
|---|---|
| Sonar gate fails on NightCrew `main` | Add tests for new code; check coverage report path in `sonar-project.properties`. |
| Scout returns 0 issues | Wrong `SONAR_TARGET_PROJECT_KEY`/org, or the target has not been analysed yet. |
| PR gate never arrives | PR analysis not set up on the target repo; check its CI. |
| Tirion hangs waiting for approval | Use its non-interactive/auto-approve flag (see `tirion --help`). |
| Email not sent | Check app password; read `runs/<runId>/report.html` instead. |
| Process dies when terminal closes | Use `nohup` / run on a VPS. |
