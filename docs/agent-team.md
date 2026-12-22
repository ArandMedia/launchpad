# The LaunchPAD agent team

Instead of one AI doing everything, LaunchPAD work runs through a small team
of Claude Code agents, each with one job, led by the main Claude session.

```
            Andrew
              |
        Lead (main Claude)  <- the only one Andrew talks to
              |
   PM -> Architect -> Back end / Front end devs -> QA -> Reviewer
              |                                          |
              +-------- fixes loop back through the lead +
              |
        Draft pull request -> CI (type check + tests) -> Andrew merges
```

## Roles

| Role | File | Job | Tools |
| --- | --- | --- | --- |
| Lead | `CLAUDE.md` | Takes the request, hands work out in order, passes each output on, settles conflicts, owns git and the PR, reports to Andrew | everything |
| Product manager | `.claude/agents/product-manager.md` | Ticket: problem, acceptance criteria, scope, roles needed | read only |
| Architect | `.claude/agents/architect.md` | Design note: files, API/data shape, security, test plan, risks | read only |
| Back end developer | `.claude/agents/backend-developer.md` | Routes, `lib/`, Prisma | edits app code |
| Front end developer | `.claude/agents/frontend-developer.md` | Pages and components, phone-first | edits app code |
| QA tester | `.claude/agents/qa-tester.md` | Tests for every criterion plus signed-out and bad-input cases; runs `npm run check` | edits tests only |
| Code reviewer | `.claude/agents/code-reviewer.md` | Diff vs ticket, correctness, ArandMedia security rules | read only |

### Business team (after a product ships)

| Role | File | Job | Tools |
| --- | --- | --- | --- |
| Marketing | `.claude/agents/marketing-strategist.md` | Channels, message, draft posts and partner notes inside the kit's budget | read only, web search |
| Sales | `.claude/agents/sales-lead.md` | Offer, funnel, automated follow-up messages (drafts) | read only |
| Fulfillment | `.claude/agents/fulfillment-ops.md` | Delivery steps, cost per unit, partner setup (e.g. Printful) as Andrew's steps | read only |
| Customer success | `.claude/agents/customer-success.md` | Onboarding, check-ins, support replies, retention, feedback to the Exaptation Engine | read only |
| Finance | `.claude/agents/finance-controller.md` | Reconciles everyone's numbers, guardrails, Omnis checks, money steps waiting | read only |
| Pipeline auditor | `.claude/agents/pipeline-auditor.md` | Quality check for the whole chain, exaptation to profit | read only |

Run a shipped product through them with `/launch`, and the whole-chain check
with `/audit`. How the pieces fit: `docs/pipeline.md`.

The tool lists in each file's front matter are the real limits: the PM,
architect and reviewer have no edit tools at all. QA's "tests only" rule and
the developers' "no tests" rule are in their instructions, and the reviewer
checks both on every diff.

## How Andrew starts a ticket

Any of these works:

- **From Claude Duet:** say what you want ("have the team fix X in
  LaunchPAD"). Claude starts a session on the repo and runs the flow as the
  lead.
- **From GitHub:** open an issue with the "Agent team ticket" template, then
  ask Claude to run it, for example `/team 42` in Claude Code.
- **In Claude Code on the Mac:** in the LaunchPAD folder, type
  `/team <what you want>`.

You get one report back and a draft pull request. Nothing merges or deploys
without your yes.

## Checks on every pull request

- **CI** (`.github/workflows/ci.yml`, actions pinned to commit SHAs): `npm ci`, `npm run check` (Prisma
  generate, type check, every test) and `npm audit` for high or critical
  issues in production packages. Free on GitHub Actions; needs no secrets.
- **Claude review** (`.github/workflows/claude-review.yml`): optional and
  off. It runs the reviewer's checklist on every non-draft PR, but it bills
  the Anthropic API per review. To turn it on, add the repository secret
  `ANTHROPIC_API_KEY` and the repository variable `CLAUDE_REVIEW` = `on`.
  Without both it is skipped. The lead's reviewer agent already reviews every
  PR the team opens, at no extra cost, so this is only worth turning on for
  PRs written outside the team (for example by Codex).

## Cost

The agents run inside Claude Code on Andrew's existing Claude plan, so they
cost nothing extra; they do use the plan's usage limits. CI is free on
GitHub Actions. The only paid piece is the optional Claude review workflow.

## Copying the team into another ArandMedia repo

1. Copy `.claude/agents/`, `.claude/commands/`, `.github/` and this file.
   The business team and auditor also need `lib/approval-gate.ts`,
   `lib/business-team.ts` and `lib/pipeline-audit.ts`.
2. Copy `CLAUDE.md` and change the first paragraph (stack, check command) to
   match the repo.
3. In the architect, developer and QA files, change the stack lines and the
   test command if the repo isn't Next.js + Vitest.
4. Make sure the repo has `SECURITY.md` (the ArandMedia App Security
   Standard), which the architect and reviewer read.
