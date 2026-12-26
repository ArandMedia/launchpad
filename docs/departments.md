# ArandMedia departments

The plan: the Claude Doc "ArandMedia AI departments blueprint" (Dec 23 2026).
Andrew said go for phases 0 and 1 on Dec 25 2026: the shared database, the
approval screen and the content machine, starting with GrizzlyDrew.

```
                    Andrew (decides and approves)
                               |
 Analytics loop --> Orchestrator (Claude, the lead) <--> Quality and approval
                               |
   Ideation    Marketing (content machine)   Sales   Operations   Finance
                               |
     Shared ops database (Neon "arandmedia-ops"): work orders, content,
     posts, leads, sales, approvals, scorecards
```

- **Ideation** is the Exaptation Engine, the Garden and the dev team (their own tabs).
- **Marketing** is the content machine: Research and Content, Creative Studio,
  Distribution and Community, Search and Website. Its 19 agents are in
  `.claude/agents/` (list in `CONTENT_AGENTS`, `lib/ops-core.ts`).
- **Sales, Operations, Finance** start as the business team's agents
  (`sales-lead`, `fulfillment-ops`, `customer-success`, `finance-controller`).
  Phase 2 adds leads, booking and email on the shared database.

## How work moves

Departments never call each other (Claude Code subagents can't anyway). Every
hand-off is a row in `work_orders`, opened by the orchestrator:

1. analytics: last week's scorecard (`buildScorecard`)
2. research: briefs and drafts for the week's mix (`weeklyMix` shifts one slot
   toward the format that worked, once each format has 3 posts)
3. creative: shot lists, graphics, edits
4. quality: the approval desk bundles the week
5. distribution: schedules only what Andrew approved
6. search: turns the best post into a page or long video

Each brand's content strategy lives in its brand file. GrizzlyDrew follows the
superfan ladder (hook that names the viewer, a signature series, stance posts,
a reply loop), and every research work order carries `WEEKLY_LADDER`.

Run a week in Claude Code with `/week grizzlydrew 2027-W02`.

## Andrew's yes

A content item goes `idea -> brief -> draft -> ready -> approved -> scheduled ->
posted`. `markReady` freezes a fingerprint of everything that goes out.
`decideItem` lets only the owner approve, with a word, on that exact
fingerprint, and stores it in `approvals`. Any edit sends the item back to
draft. `postingCheck` is what any poster must pass first. No code here posts,
sends or spends; approved items show a posting pack to copy by hand until
Andrew connects a scheduler.

Customer-facing copy talks about results, not the tools behind the work
(Andrew's rule, Dec 25 2026); `brandRuleProblems` flags copy that names them.

## The shared database

- Neon project **arandmedia-ops** (free plan), schema in `db/ops-schema.sql`.
- Reached with a second Prisma client on `OPS_DATABASE_URL`, raw SQL only. It is
  not LaunchPAD's database and has no Prisma migrations, because LaunchPAD's
  preview builds run migrations against the live database.
- Brand rules live in `docs/brands/<brand>.md`; the `brands` table holds the id,
  name and channels.

## The Departments tab

`/lifeos/departments` (Work group). Owner only. Shows the brand's week: work
orders by department, "Waiting for your yes" with Approve, Ask for changes and
Reject, approved items' posting packs with Copy, and the scorecard with a form
to type in each post's numbers.

## Cost

$0 now: Neon free plan, Vercel and Claude Code on the plans Andrew already has.
Optional later: Buffer for scheduling ($0 for 3 channels), paid voice or video
tools only when the scorecard says they pay for themselves.

## Not built yet (needs Andrew)

- Accounts: TikTok business, Instagram professional, YouTube channel, Buffer.
- Posting through Buffer behind `postingCheck`, once his Buffer account exists
  so it can be tested against the real service.
- Importing post numbers automatically from each platform (typed in for now).
- Phase 2: leads, booking and email on the shared database (AM Consult HVAC).
