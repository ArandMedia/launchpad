# The ArandMedia pipeline: from first idea to profit

Andrew's picture, from a voice call on Dec 22, 2026: go through the
exaptation and the Garden "to come up with an idea structure, what we can
build", hand it to the agents for "building, testing... make sure it's
perfect, ready for market", then a set of business agents (marketing, sales,
fulfillment and more) that "communicate to each other... to basically get this
now ready for consumers". "Multiple systems working together. From end to end,
from ideation all the way through to it operating and making revenue. And
profit." And "a quality check for the whole process, all the systems... to
make sure that all of it works how it absolutely should be working."

## The chain

```
 1 Exaptation Engine     finds a seed: something that works in one field and should work in another
        |  seed (evidence, demand, scores, cheap test)
 2 Garden                sieve -> structure scoring on public data -> plan + 4 deliverables -> tests -> grow?
        |  plan (structure, price, profile, projection, targets) once the tests say grow
 3 Dev team              PM -> architect -> developers -> QA -> reviewer -> draft PR (Andrew merges)
        |  release (what was built, price, delivery, QA/review/CI verdicts)
 4 Business team         marketing -> sales -> fulfillment -> customer success -> finance
        |  launch kit (numbers in code, words by the agents, every outbound step a draft)
 5 Pipeline auditor      checks every stage, every hand-off and every number; PASS or BLOCKED
        |
 6 Approval gate         Andrew says yes to each post, message, ad, purchase or payment
        |
    operating: weekly numbers in the Garden's nurture stage; customer notes go back to step 1
```

Claude is the single lead throughout: Andrew talks to one Claude, and every
agent reports to it. Subagents can't call each other, so every hand-off goes
through the lead, and each one names what it carries.

## Stage by stage: what each hands the next

| From | To | Hands over | Checked by the auditor |
| --- | --- | --- | --- |
| Exaptation | Garden | The find, evidence, demand signal, scores, cheap test | Evidence exists and was seen in a live search, demand written down, scores in range, test has go and stop lines |
| Garden | Dev team | Structure, price, profile, 12-month projection, targets, the four plans, tests | Sieve passed (or override on record), structures ranked on survival and profit together and recompute, structure labelled honestly, price and projection recompute, all four plans written, tests say grow and aren't simulated, the data's pick can pay for itself |
| Dev team | Business team | Release: name, price, per month or sale, delivery, free tier, PR, QA, review, CI | Real build, for this seed, QA PASS, review APPROVE, CI green, price and delivery match the plan |
| Marketing | Sales | Sign-ups needed, message, budget | Budget = customers a month x cost to win one; sign-ups x benchmark conversion reach the target |
| Sales | Fulfillment | Price, paying customers a month | Same target as marketing; funnel ends at it; real price; every follow-up is a gated draft |
| Fulfillment | Customer success | Delivery mode, cost per unit, service level | Cost per unit matches the benchmark margin; delivery matches how it was built |
| Customer success | Finance | Churn target, retention costs | Churn target matches the plan's; feedback goes back to the Exaptation Engine |
| Finance | Lead | Financial book, guardrails, money steps | Book recomputes; every month adds up; marketing and fulfillment lines match their plans; positive margin; profit within 12 months; price under the Omnis ceiling; free tier for people with little money |
| Everyone | Approval gate | Draft posts, emails, outreach, ads, purchases | Nothing approved or done without Andrew's yes on record; no edits after approval; every money step has an amount; ads inside budget and only at 3x or better |

A **block** stops the launch until it's fixed. A **warning** is something
Andrew should know before he says yes. Simulated test results and stand-in
releases are marked, and the auditor always blocks them, so a dry run can
never pass for a real launch.

## The approval gate

`lib/approval-gate.ts`. Every outbound step the business team prepares is an
`OutboundAction` and starts as a draft: email, text, public post, partner or
prospect message, publishing, listings, price changes, ad spend, purchases,
payments and refunds. Only Andrew approves one, in his own words. The approval
is tied to a fingerprint of the exact content (and the amount, for money), so
changing one word or one dollar afterwards cancels it. There is no code that
sends, posts, buys or pays; anything that ever does must call `gateCheck` and
stop if it fails.

## The code

| File | What it does |
| --- | --- |
| `lib/approval-gate.ts` | Drafts, Andrew-only approval, fingerprints, `gateCheck` |
| `lib/business-team.ts` | `buildLaunchKit`: the business team's numbers, hand-offs and drafts, free and in code |
| `lib/pipeline-audit.ts` | `auditPipeline`: every check above, with a readable report |
| `lib/pipeline-dry-run.ts` | One real-evidence seed run end to end; output in `docs/pipeline-dry-run.md` |
| `lib/garden-structure.ts` | `planFactsFor` moved here from the Garden service so the dry run and the Garden share it |
| `.claude/agents/*.md` | The six new agents (marketing, sales, fulfillment, customer success, finance, auditor) |
| `.claude/commands/launch.md`, `audit.md` | `/launch` and `/audit` in Claude Code |

## Cost

Everything here is free: no model calls, no paid APIs, no new packages. The
agents run inside Claude Code on Andrew's current plan. The Garden's four
written plans still need the one capped model call that needs
`ANTHROPIC_API_KEY` in Vercel; without it, the auditor blocks at the Garden
and says so.

## What's Andrew's

- Each yes at the approval gate (every post, message, ad, purchase or payment).
- Merging the dev team's pull requests, which deploys.
- Accounts and keys: `ANTHROPIC_API_KEY` in Vercel for the Garden's plans; a
  print partner such as Printful (account and key in Vercel) only if a product
  is physical; a sending service only when he wants messages to go out by
  themselves.

## Not built yet

- A Launch tab in the app that builds the kit and runs the audit for a
  growing plant, with Approve buttons for each draft. Today the lead runs the
  business flow in Claude Code.
- Sending. Approved drafts are sent by hand until Andrew chooses a sending
  service and turns it on.
