# Omega implementation notes

- Standalone packages use the `@future-agi/omega-*` npm scope. No package from `@omega/*` is used.
- `@future-agi/omega-core` supplies `defineWorkflow`, `toolStep`, and `AgentWorkflowRunner`.
- `AgentWorkflowRunner` runs the Noctua cycle workflow and emits `workflow.checkpointed` events.
- The event handler writes the latest checkpoint to a temporary file and renames it atomically.
- The runner uses `FileOmegaDurableTaskJournalStore` under `STATE_DIR`, with a stable run-and-cycle journal key.
- The cycle tool is replayable because the per-item state mirror and GitHub branch/PR lookups guard repeated work.
- Workflow callbacks are awaited before Omega schedules the next superstep.
- The typed `state/current-run.json` mirror is saved before each external side effect.
- If a workflow tool was in flight at process death, the mirrored item state tells the cycle what to resume.
- Git branches and pull requests use stable keys and lookup-before-create behavior to avoid duplicates.
- The nightly lifecycle is a bounded loop with `RUN_DURATION_HOURS`, per-cycle limits, and a per-night cap.
- The Scout, Fixer, Gatekeeper, and Reporter are separate TypeScript modules with typed handoffs.
- `@future-agi/omega-memory` is installed as the supported memory layer; restart-critical issue progress is mirrored in atomic local JSON state.
- `@future-agi/omega-sdk` provides the agent and tool facade used by the Omega workflow runtime.

References: [Omega cookbook 39](https://github.com/future-agi/omega/tree/main/examples/cookbook/39-crash-safe-workflow), [cookbook 41](https://github.com/future-agi/omega/tree/main/examples/cookbook/41-nightly-scheduled-agent), [cookbook 52: supervise CLI subagents](https://docs.futureagi.com/docs/omega/cookbook/52-supervise-cli-subagents), [workflow crash recovery](https://docs.futureagi.com/docs/omega/how-to/workflows/resume-after-a-crash).
