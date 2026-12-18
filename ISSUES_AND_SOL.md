# Current Issues and Solutions

## Current status

- TypeScript build and ESLint pass.
- 28 Vitest tests pass with 82.62% statement coverage.
- The latest run was a dry run (`2026-12-18T14-25-39-444Z-86f58839`). Scout found 21 eligible issues and tried the configured first two.
- No fixes or pull requests were produced in that run. Tirion exited before editing either worktree.
- `.env` is local and ignored by Git. Do not add it to a commit.

## Issues to resolve

### 1. Tirion cannot open a worktree instance registry

The latest dry-run log reports `io error: disk I/O error` opening `.instance_registry.db` in two Tirion workspace folders. Tirion says this file tracks processes using the cache and must not be removed while another Tirion process is using that workspace.

**Solution:** close all Tirion desktop and CLI sessions, then rename or remove only the `.instance_registry.db` files named in the failed log entries so Tirion can rebuild them. Preserve the surrounding workspace directories. Retry `npm run once -- --dry-run` and confirm Tirion completes a fix before starting a live run.

### 2. Live target-repository flow is not verified

The runs so far were dry runs, so branch pushes, PR creation, target-repository SonarQube analysis, SMTP delivery, and the real quality-gate retry path have not been confirmed end to end.

**Solution:** after the dry run succeeds, run `npm run once` and verify the PR, target SonarQube gate, and report email. Keep `DRY_RUN=true` until Tirion and the local diff guards complete successfully.

### 3. Noctua's own SonarQube workflow has not been confirmed green

The GitHub Actions workflow is configured, but its remote result must be checked in the repository's **Actions** tab after code is pushed. The `SONAR_TOKEN` repository secret must be present and valid.

**Solution:** commit and push the project, inspect the `sonar` workflow run, then confirm the Noctua project quality gate in SonarQube Cloud. Fix any scanner or gate failures before a long run.

### 4. npm reported dependency advisories during installation

The install reported 10 advisories (5 moderate, 1 high, 4 critical); the dependency tree has not been audited or automatically changed.

**Solution:** run `npm audit`, review which packages and dependency paths are affected, then update or override dependencies deliberately and rerun build, lint, and tests. Avoid `npm audit fix --force` without reviewing breaking changes.

### 5. Groq is not currently called by Noctua's workflow

The current Omega workflow runs a checkpointed tool step; issue fixes are delegated to the Tirion CLI. Configuring Groq with `omega setup` does not change Tirion's provider or add model calls to Noctua.

**Solution:** configure Groq separately in Tirion if you want Tirion to use it. To have Noctua agents call Groq directly, add model-backed Omega agent steps and provider configuration, then test them separately.

## Resolved

- Omega's `OMEGA_WORKFLOW_TOOL_JOURNAL_ABSENT` warning: the runner now uses a file-backed Omega tool journal under `state/`, keyed by run and cycle. The latest cycle has a `succeeded` journal record.
