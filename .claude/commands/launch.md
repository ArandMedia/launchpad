---
description: Run a built product through the business team (marketing, sales, fulfillment, customer success, finance) and the pipeline auditor, with you as the lead
argument-hint: <Garden plant or product, and its dev team pull request>
---

Run this product through the LaunchPAD business flow, following "The business
flow" in CLAUDE.md, with you as the lead:

$ARGUMENTS

Build the launch kit with `buildLaunchKit` (`lib/business-team.ts`), then call
marketing-strategist, sales-lead, fulfillment-ops, customer-success and
finance-controller in that order, passing each the kit and the full output of
the ones before it. Then call pipeline-auditor. Nothing is sent, posted,
bought or paid: every outbound step stays a draft for Andrew. Finish with one
short report: does it make money, what the auditor found, and the drafts
waiting for his yes.
