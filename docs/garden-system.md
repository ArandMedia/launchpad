# The Garden: ArandMedia's idea engine, seed to growth

Andrew's picture of the system, from a voice call on Dec 21, 2026: the
Exaptation Engine "just creates the seed... it is the beginning point of an
idea." A seed needs "the right conditions, the right environment" to grow, so
the next step is to "create the garden," plant the seed, then nurture it.
"Shitty ideas shouldn't even make it to the surface." The garden is "all the
parts of a business... ideation, marketing, sales, operations and fulfillment,
and finances," run the way a top consulting firm runs a problem.

This doc is the plan; the code is in `lib/garden-*.ts`, `app/api/lifeos/garden`
and the Garden tab (Work > Garden).

## Decision rule behind every stage

Build for the people struggling the most. Keep it affordable. Give people an
abundance of resources. Constraints are human-made and should solve problems,
not cause them. Business model: build it, get it making money, cut what
doesn't work, grow what does, and maybe sell it.

## The five stages

```
 Exaptation Engine ──► 1 Seed tray ──► 2 Sieve ──► 3 Garden plan ──► 4 Test & decide ──► 5 Nurture
        ▲                                 │ (compost)        │                │ kill      │ prune / transplant
        └──────────── feedback loop: customer notes become new problem-first seeds ◄───────┘
                      and every outcome teaches the Exaptation Engine's learning log
```

1. **Seed tray.** Finds from the Exaptation Engine's hand-off queue (already
   above its priority and confidence bar) show up here. A find can also be sent
   by hand. Nothing costs money yet.
2. **Sieve (free, rule based).** Kills weak seeds before anyone spends time on
   them. Checks, each with a plain reason:
   - Real and in use: at least one piece of evidence and evidence 2/5 or more.
   - People want it: demand 3/5 or more, with a demand signal written down.
   - Our principle: affordable 3/5 or more and reach 3/5 or more.
   - We can build it: software 3/5 or more, or a software or hybrid build.
   - Risk 3/5 or less.
   - Priority and confidence floors (60 and 50 by default).
   - Not a repeat of something that already failed in the learning log.
   A seed that fails goes to the compost with its reasons. Andrew can still
   plant it anyway; that choice is recorded.
3. **Garden plan, driven by data (Dec 21 rework).** Andrew: the garden is "an
   actual like tool that runs through data points and metrics... of real data
   to structure those five parts... what would be the best structure for
   probability outcomes of success?"
   - **Score every structure (free, no model).** `lib/garden-structure.ts`
     runs all eight structures through the five parts against public
     benchmarks in `lib/garden-benchmarks.ts`: BLS five-year establishment
     survival by sector (the starting chance), NYU Stern (Damodaran) gross
     margins by industry, Recurly churn, Shopify/Dynamic Yield and ChartMogul
     conversion, marketplace take rates, and the 3:1 lifetime-value-to-cost and
     12-month payback targets. The seed's own numbers (who pays, how often they
     need it, ability to pay, price, cost to win a customer, fixed costs, new
     customers a month) are starting guesses Andrew can change. Each structure
     gets an estimated chance of success with every driver and source shown.
     Each structure also gets a profit score from the same 12-month
     projection the financial book uses (60% how soon a month turns a profit,
     40% where year one ends against everything it cost), and the ranking uses
     survival and profit together (the square root of the two multiplied, so
     both have to be good). The data's pick is the best-ranked structure that
     keeps the affordability rule (about $15 a month for people with little
     money, $60 for some). Andrew, Dec 22, 2026: "why can't the garden do
     both? Look at survivability and profitability."
   - **Write the full plans (one capped model call).** For the chosen
     structure: a marketing plan and strategy, a sales plan and strategy, a
     delivery, satisfaction and retention loop, and a financial book. The model
     is given the data and can't change the structure or the numbers; the
     12-month projection, margin and break-even are computed in code.
   - **Targets for execution.** The chosen structure's benchmarks become the
     plan's targets (churn, cost to win a customer, lifetime value to cost,
     conversion, gross margin, monthly profit), which the grow and nurture
     stages track every week.

   Earlier version of this stage, kept for reference. Matches the seed to
   its environment:
   - **Structure**: subscription, product, service, marketplace, licensing,
     data product, nonprofit or hybrid, with why, and why not the runners-up.
   - **Brand**: AM Consult, GrizzlyDrew, Ways Direct, Holdings Club,
     PBGearbag, Eggsperiment, or a new brand.
   - **The five business functions**: ideation (the offer), marketing, sales,
     operations and fulfillment, finances. Each gets a plan, its riskiest
     assumption and a first step.
   - **Unit economics**: price, unit cost and monthly fixed cost. Margin and
     break-even are worked out in code, not by the model.
   - **The case for killing it**, written by the model as a red team.
4. **Test & decide (consulting style, hypothesis driven).** The plan comes with
   an issue tree: one key question broken into parts that don't overlap, one
   per business function. Each part has a hypothesis, a cheap test, a metric
   and pass/kill lines set before the test runs. Andrew records the numbers.
   The code suggests the decision:
   - **Kill** if an ideation (does anyone want it) or finance (can it pay)
     hypothesis that must pass fails.
   - **Replant** (new structure or brand) if only marketing, sales or
     operations must-pass parts fail: the seed may be fine, the soil isn't.
   - **Grow** when every must-pass part passes.
   - **Keep testing** otherwise.
   The suggestion is never applied by itself; Andrew presses the button.
5. **Nurture.** Weekly watering: log revenue, cost to serve, marketing and
   other spend, customers, new and lost customers, visitors and a note. Each
   week is read against the plan's targets.
   The code reads the last weeks and suggests:
   - **Prune** when margin is negative three weeks running or customers fall
     three weeks running: cut the part that isn't working.
   - **Transplant** (scale up, move brands or sell) when margin is positive
     and customers grew four weeks running.
   - **Keep watering** otherwise.

## Feedback loop

- Customer feedback logged on a plant can be sent to the Exaptation Engine as
  a new problem-first seed (the Exaptation tab opens with it filled in).
- Every decision teaches the engine: grow marks the hand-off find "worked",
  kill marks it "flopped", and seeds sent by hand write the same lesson
  straight into the learning log.

## Guards

- Owner only: every Garden route checks the LaunchPAD owner on the server and
  answers 404 to anyone else (security rule 1).
- Cost: the only paid step is the garden plan. It goes through the same
  monthly cap as the Exaptation Engine ($40 by default), uses low effort, and
  is limited to 20 plans a day and one at a time (rule 4).
- Model output is untrusted: every field is checked, cut to length and
  clamped in code; numbers like margin and break-even are computed, not taken
  from the model (rule 11). Nothing is published, bought or sent.
- Storage: one private JSON file in the existing Vercel Blob store
  (`exaptation/garden.json`), no database migration, because preview builds
  share the production database.

## What it needs from Andrew

- The same `ANTHROPIC_API_KEY` in the LaunchPAD Vercel project that the
  Exaptation Engine needs. Without it, everything but the garden plan works.
- Optional: `GARDEN_SIEVE_MIN_PRIORITY`, `GARDEN_SIEVE_MIN_CONFIDENCE`,
  `GARDEN_DAILY_PLANS` to tune the sieve and the daily plan limit.
