# LifeOS modular architecture

LifeOS is the private, owner-only operating layer inside LaunchPAD. It is not a second application and does not copy LaunchPAD client or project records.

## Operating model

Every domain uses the same closed loop:

1. Current state — the factual baseline.
2. Desired state — the outcome being pursued.
3. Gap — the constraint between the two states.
4. Active system — routines and operating rules intended to close the gap.
5. Next actions — small executable moves.
6. Evidence — measurements and observations that change a decision.

The six domain boundaries are Health, Wealth, Relationships, Self & Purpose, ArandMedia, and Operation OMNIS. Today is the execution surface, Timeline is the Life-to-Hour planning surface, and Insights is the review/adaptation surface.

## Check-in and Sprint

Three short loops feed the domain pages, so the owner fills in one screen instead of several:

- **Daily, `/lifeos/check-in`:** today's top three, then one form that saves the after action review, sleep, energy, the day's workout and tomorrow's top three.
- **Weekly, `/lifeos/weekly-review`:** the existing review plus five numbers for wealth and business.
- **Every 13 weeks, `/lifeos/sprint`:** one target each for health, wealth and ArandMedia, shown against the time used, and the sprint after action review with the daily lessons beside it.
- **When the plate feels full, `/lifeos/capacity`:** the hours of the owner's own steps that are waiting, against the hours protected each week. Readings are loaded by the owner as a JSON file and kept in the private Blob store under `capacity/`, never in this repository, because it names projects and tasks.

They add no tables. Top-three items are `LifeOSAction` rows with `dueAt` on the day. Sprint targets are `LifeOSGoal` rows with horizon `SPRINT`, whose `targetUnit` names the measure. Weekly numbers are `LifeOSMeasurement` rows with source `WEEKLY_REVIEW`. The sprint review is a `QUARTERLY` `LifeOSReviewCycle` that starts on the sprint's first day. Sleep, energy and workouts keep their field encryption; weekly money numbers are stored like every other wealth measurement. The rules are in `lib/lifeos-scorecard.ts`.

## Compatibility and source of truth

- `LifeOSGoal` remains the outcome model. Existing records are classified as `OMNIS` by the additive migration; no record is rewritten or deleted.
- `LifeOSTimeBlock` remains the agenda and calendar execution model.
- `LifeOSReview` remains the daily after-action review model.
- LaunchPAD `Client` and `Project` records remain canonical for ArandMedia. The LifeOS workspace links to them and stores only strategic operating context.
- Domain state, routines, actions, metric definitions, measurements, principles, relationship commitments, periodic reviews, integrations, and audit events are additive owner-scoped records.

## Privacy and data handling

Every query and mutation is scoped to the configured owner ID and fails closed for signed-out, client, and non-owner team sessions. The AAR screen accepts a granular manual health and sleep check-in, keyed by stable metric identifiers so sleep stages, recovery signals, activity, and body measurements remain usable for history and correlation views. Health values and notes are serialized and encrypted with AES-256-GCM before storage in `LifeOSHealthMeasurement`; the record stores ciphertext, a unique IV, and authentication tag. Set `LIFEOS_HEALTH_ENCRYPTION_KEY` to a dedicated secret in production. `SESSION_SECRET` is accepted as a deployment-compatible fallback and is context-derived before use.

The shared LifeOS shell is left-hand friendly: navigation uses a right rail at wide desktop and landscape-tablet widths, while narrower layouts place the navigation above the workspace instead of beside the user's working hand.

Integration records declare scopes, consent state, and retention. A real connection can be disconnected, then its connection record and provider-imported evidence can be deleted. Manual evidence is not included in provider deletion.

## Connector readiness

- Apple Health: requires a private signed iPhone companion that requests HealthKit authorization, exchanges only the approved types, and submits to an authenticated owner endpoint. The web application cannot read HealthKit directly.
- Oura: requires a registered provider application, OAuth callback, encrypted token storage, declared scopes, refresh/revocation handling, and a retention policy.
- Hume: requires a registered provider application, explicit consent, API authorization, declared signal scope, and a retention policy.
- Financial accounts: no provider is selected. Manual evidence is available without implying account connectivity.

No connector displays synthetic provider data or a connected state before authorization exists.

## Exaptation Engine

Work > Exaptation (`/lifeos/exaptation`) finds exaptations: things that already exist and already work in one field (a technology, material, method, biological trait, tool or business model) and the evidence that they would work as well or better in another. It is not an open-ended idea generator; every result names an existing thing in real use, where it is used now, where it would work, the mechanism, the math, evidence, demand, risks and one cheap test. Results without a named thing and its current use are dropped.

### How a run works

- Two starting points: thing first (name something that exists; it is broken into uses, positives, negatives and attributes) and problem first (describe a job by what it must do).
- Three passes in one conversation with the model (`lib/exaptation-engine-model.ts`): break the subject into a tree of traits and sub-traits; search every level, including combinations of traits from different branches; then critique the candidates, check demand and submit the final report. The conversation only grows at the end, and the tool list never changes between passes.
- Sources can come from any field. The default software focus favors targets a small team can build as software and limits software-to-software transfers to a third; physical builds are flagged and rank lower. "Any build" weighs everything equally.
- A deep run lets the model use web search. Evidence counts as found in live search only when its URL appeared in that run's search results.
- Scores are computed in code from the model's 0 to 5 ratings (`lib/exaptation-engine.ts`). Priority weighs fit, evidence, demand, affordability, ease, reach and (with the software focus) buildability as software, minus risk. Confidence rests on fit and evidence minus risk, capped at 55 with no live-search source and 75 with one.

### Learning, spend and storage

- Tracked cheap tests, ended experiments and hand-off outcomes are stored as results. Each run gets the newest passes and fails as lessons (`lessonsFrom` in `lib/exaptation-tracker.ts`). The tab shows the hit rate and the average confidence of passed against failed results.
- Every paid call records its cost from the API's token counts (`lib/exaptation-spend.ts`). New work stops once the monthly cap is reached; a run skips web search in later passes once it nears the per-run cap. The hard ceiling is the spend limit on the API key in the Claude Console.
- Server data lives as small private JSON documents in Vercel Blob under `exaptation/` (`lib/exaptation-store.ts`): the spend ledger, results, pulse days and digest, experiments and the hand-off queue. No database migration. Writes are last-write-wins, which suits one owner.
- Run history and the personal trait catalog are kept in the browser.

### Pulse (off until switched on)

- Daily: free public posts from Hacker News (Ask HN) and Stack Exchange (money, parenting, workplace, diy, cooking, softwarerecs, webapps) are sorted into themes by one small model call. Weekly: themes that clearly grew are paired with an engine match in a digest (`lib/exaptation-pulse.ts`).
- `vercel.json` schedules `/api/exaptation/cron?job=daily` at 11:00 UTC and `?job=weekly` on Mondays at 12:30 UTC. The route needs `CRON_SECRET` and does nothing unless `EXAPTATION_PULSE_ENABLED` is `true`. The owner can run either job by hand from the tab.
- Reddit, app-store reviews and search trends would add a lot but need accounts or paid access, so they are not wired in.

### Experiments

- For any result, the engine drafts a small landing page, a post to copy and a success bar (`lib/exaptation-experiments.ts`). A draft is private. Only after the owner presses Approve is it served publicly at `/e/<slug>` (not indexed), where it counts visits and presses of one button and collects no personal details. Ending it scores passed, failed or inconclusive; passed and failed become lessons, and a pass goes to the hand-off queue. Nothing is posted to any outside account.

### Hand-off queue and feed

- Finds at or above the high-potential bar (priority 70 and confidence 60 by default), passed experiments and anything sent by hand are queued with a complete brief: the exaptation, math, demand, evidence, experiment results, who it is for, why it fits ArandMedia's principle, a suggested business model, software scope, first milestone, risks and the cheap test (`lib/exaptation-handoff.ts`). Marking a find worked or flopped teaches the engine.
- Outside agents read the queue at `/api/exaptation/feed` with `Authorization: Bearer <EXAPTATION_HANDOFF_TOKEN>`:
  - `GET /api/exaptation/feed?status=queued` returns `{ items: [...] }`, each with `id`, `status`, `match`, `extras` and `brief` (Markdown).
  - `GET /api/exaptation/feed?status=queued&format=md` returns the briefs as one Markdown document, each starting with `<!-- id: ... -->`.
  - `POST /api/exaptation/feed` with `{ "ids": ["..."], "action": "picked_up" }` marks briefs picked up.
  - With no token set, the feed answers 404. The token can only read briefs and mark them picked up.

## The Garden

Work > Garden takes the Exaptation Engine's hand-off finds through the rest of
the idea engine: a free rule-based sieve, a garden plan (business structure,
ArandMedia brand, the five business functions, unit economics and an issue tree
of tests, made by one capped model call), a test-and-decide stage that suggests
grow, replant or kill, and weekly nurturing that suggests prune or transplant.
Customer feedback can be sent back to the Exaptation tab as a new problem.
Grow and kill decisions mark the hand-off find worked or flopped, so the engine
learns. Data lives in the private Blob document `exaptation/garden.json`. See
`docs/garden-system.md`.

## Release and migration

`prisma migrate deploy` runs against the non-pooled production URL during the Vercel build. The modular migration is additive: it adds goal classification columns and new tables/indexes/foreign keys. It does not drop, rename, or backfill personal content beyond the safe `OMNIS` default for existing goals.
