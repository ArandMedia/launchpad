---
description: Run a ticket through the agent team (PM, architect, developers, QA, reviewer) with you as the lead
argument-hint: <issue number or plain request>
---

Run this ticket through the LaunchPAD agent team, following "The flow for
every ticket" in CLAUDE.md, with you as the lead:

$ARGUMENTS

If that is a number, it's a GitHub issue in this repo: read it first (read
only). Call the subagents in order, pass each one the full output of the
ones before it, settle any disagreements yourself, and keep a team log. Stop
at a draft pull request. Finish with one short report: what changed, the QA
and review verdicts, and what's left for Andrew.
