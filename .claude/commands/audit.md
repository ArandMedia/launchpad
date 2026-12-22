---
description: Run the whole-pipeline quality check (exaptation to profit) on a seed, or the dry run
argument-hint: <Garden plant, or "dry run">
---

Run the pipeline auditor on:

$ARGUMENTS

For "dry run", run `npx vitest run lib/pipeline-dry-run.test.ts` and summarise
`dryRunMarkdown(runDryRun())` (also in `docs/pipeline-dry-run.md`). Otherwise
gather the plant, the release and the launch kit, run `auditPipeline`
(`lib/pipeline-audit.ts`), then call the pipeline-auditor agent with the
result. Report PASS or BLOCKED, where the chain stops, and who fixes each block.
