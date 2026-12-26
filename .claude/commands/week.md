---
description: Run one brand's week through the content machine, with you as the orchestrator
argument-hint: <brand id, e.g. grizzlydrew> <ISO week, e.g. 2027-W02> [focus topics]
---

Run this brand's week through ArandMedia's departments, following
`docs/departments.md`, with you as the orchestrator:

$ARGUMENTS

1. Read `docs/brands/<brand>.md` and the week's work orders on the Departments
   tab (open them there, or with `openWeek` in `lib/ops-db.ts`, if none exist).
2. Call analytics-loop for last week's scorecard.
3. Research: trend-spotter, audience-researcher and keyword-finder, then
   post-writer and email-writer with the work order's mix.
4. Creative: video-maker, graphic-designer, voiceover (where needed) and editor.
5. approval-desk checks everything. Save each passing item as ready with
   `saveDraft(item, true)` so it shows under "Waiting for your yes".
6. Stop. Nothing is posted, sent or paid. Finish with one short report to
   Andrew: how many items wait for his yes, anything held back and why, and
   last week's one-line scorecard.

After Andrew approves items, run scheduler, short-form-poster and
long-form-poster for the posting plan, and comment-dm-agent plus escalation on
any comments he passes you. Then search: repurposer, seo-writer, page-updater.
