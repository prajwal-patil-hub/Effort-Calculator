# Effort Calculator

Estimate developer effort for the issues that actually arrive from production — Sev-1 outages, change
requests, data fixes, security patches — and get a number you can defend in a meeting.

Most estimates are wrong because they only count coding time. This tool makes the whole chain visible:
investigation, design, development, unit tests, code review and rework, QA and regression, UAT support,
deployment and documentation, plus a contingency buffer and the flat cost of change control. Then it
rolls the list up into person-days, elapsed calendar days, cost by role, charts, and — once you log what
things really took — a measure of how good your estimates are.

Everything runs in the browser. No server, no account, no data leaving your machine.

---

## Quick start

```bash
npm install
npm run dev      # http://localhost:5173
```

Other scripts:

| Command | What it does |
|---|---|
| `npm run build` | Type-check and produce a static bundle in `dist/` |
| `npm run preview` | Serve the built bundle locally |
| `npm test` | Run the calculation and export test suites |
| `npm run lint` | Lint with oxlint |

Click **Load sample issues** on first run to see four realistic production issues already filled in.

---

## The estimation model

Three methods are available, and you pick one **per issue** — they can be mixed freely in the same list.

### Method A — Factor-driven (the default)

The baseline hours for the issue type are adjusted by three multipliers, then fanned out into activities:

```
adjustedDev = TypeBaseHours × Complexity × Familiarity × ImpactBreadth × Skill × Clarity

analysis      = adjustedDev × type.analysisRatio
design        = adjustedDev × type.designRatio
development   = adjustedDev                         ← ratio is 1 by definition
unitTesting   = adjustedDev × type.unitTestRatio
codeReview    = adjustedDev × type.reviewRatio
qaRegression  = adjustedDev × type.qaRatio
uatSupport    = adjustedDev × type.uatRatio
deployment    = adjustedDev × type.deployRatio
documentation = adjustedDev × type.docRatio

subtotal = Σ activities
TOTAL    = subtotal × (1 + riskBuffer / 100) + fixedProcessHours
days     = TOTAL / hoursPerDay
```

Two details in that last line are deliberate, and they matter:

- **Fixed process hours are added, not scaled.** Raising a change record, chasing an approval and
  filing audit evidence costs roughly the same whether the fix is thirty minutes or three weeks.
  Treating it as a percentage systematically under-estimates small tickets and over-estimates
  large ones.
- **Contingency does not apply to it.** A buffer covers unknowns in the *work*; the paperwork is a
  known, fixed quantity.

**Why the ratios are per-type and not global.** A Sev-1 production bug is often thirty minutes of code
after six hours of tracing; a change request is the opposite. A single global "testing is 30% of dev"
rule would make both estimates wrong. So `analysisRatio` is **1.0** for a Sev-1 and **0.25** for a change
request, and each type carries its own shape.

Multiplier tables, all editable in Settings:

| Complexity | ×    | Familiarity | ×    | Impact breadth | ×    |
|---|---|---|---|---|---|
| Trivial | 0.50 | Expert — wrote it | 0.80 | 1 module | 1.00 |
| Low | 0.75 | Familiar | 1.00 | 2–3 modules | 1.30 |
| Medium | 1.00 | Some exposure | 1.30 | 4–6 modules | 1.65 |
| High | 1.75 | New / legacy / undocumented | 1.80 | 7+ / cross-system | 2.10 |
| Very High | 3.00 | | | | |

| Skill / seniority | ×    | Clarity / reproducibility | ×    |
|---|---|---|---|
| Principal / Expert | 0.80 | Fully specified / reliable repro | 1.00 |
| Senior | 1.00 | Mostly clear, minor gaps | 1.25 |
| Mid-level | 1.35 | Vague — needs investigation first | 1.60 |
| Junior | 1.90 | Intermittent / cannot reproduce | 2.50 |

**Skill is separate from familiarity on purpose.** A principal engineer who has never seen this
service is fast at *reasoning* and slow at *locating*. Multiplying the two captures that; a single
"experience" slider could not.

**Clarity is usually the largest unknown on a production defect.** "It is sometimes slow" and "here
is a stack trace" are not the same job, however identical the eventual fix turns out to be.

Skill and clarity are neutral by default and live in the expanded row rather than the main table,
so a routine issue is still a three-second row to fill in.

Medium / Familiar / 1 module / Senior / Fully specified is the reference point — all five multipliers are 1.00 there, which is what
the type baselines are calibrated against.

### Method B — Three-point (PERT)

For work where the honest answer is "it depends how deep the rabbit hole goes":

```
expected = (optimistic + 4 × mostLikely + pessimistic) / 6
sd       = (pessimistic − optimistic) / 6
```

The app shows the expected value plus confidence bands (`±1 sd` ≈ 68%, `±2 sd` ≈ 95%). Quote the expected
value internally; commit to the 95% figure when a date is externally promised.

### Method C — Manual

Type the hours in directly. For when you already know, or a vendor quoted you. No breakdown is derived,
because nothing was derived.

---

## Cost

Cost is computed per role rather than from a single blended rate, so it reflects who actually does the
work. Each activity maps to role weights (editable in Settings):

| Activity | Dev | QA | BA | DevOps |
|---|---|---|---|---|
| Analysis / Investigation | 0.5 | — | 0.5 | — |
| Design | 1.0 | — | — | — |
| Development | 1.0 | — | — | — |
| Unit Testing | 1.0 | — | — | — |
| Code Review & Rework | 1.0 | — | — | — |
| QA & Regression | — | 1.0 | — | — |
| UAT Support | — | 0.5 | 0.5 | — |
| Deployment / Release | 0.2 | — | — | 0.8 |
| Documentation | 0.5 | — | 0.5 | — |

`cost = Σ (activityHours × roleWeight × roleRate)`

The contingency buffer is distributed pro-rata across activities before this split, so role hours always
sum to the issue total — a buffer is real work done by real people, not a free number at the end.

Fixed process overhead is not one of the nine activities — it is approvals and paperwork — so it has
its own role mix (40 / 10 / 30 / 20 by default), also editable.

PERT and manual rows have no activity breakdown, so they use a configurable default role mix
(60 / 25 / 10 / 5).

**Role rates start at zero on purpose.** An invented rate produces an invented cost that looks entirely
credible, so cost stays hidden until you set at least one real rate in Settings.

---

## Built-in issue types

Fourteen types ship by default. All are editable, deletable, and restorable; you can add your own.

| Type | Base dev hours | Contingency | Fixed process | At the reference point |
|---|---|---|---|---|
| Bug — Sev 1 / Critical | 4 | 30% | 2 h | 23.6 h |
| Bug — Sev 2 / High | 5 | 20% | 1 h | 20.5 h |
| Bug — Sev 3 / Medium | 4 | 15% | 0.5 h | 13.2 h |
| Bug — Sev 4 / Low / Cosmetic | 2 | 10% | 0.25 h | 5.4 h |
| Hotfix / Emergency Patch | 3 | 30% | 3 h | 18.2 h |
| Change Request | 16 | 15% | 2 h | 50.8 h |
| Enhancement | 12 | 15% | 1.5 h | 35.7 h |
| New Feature | 32 | 20% | 4 h | 122.3 h |
| Data Fix / Correction | 3 | 25% | 3 h | 16.7 h |
| Configuration Change | 2 | 15% | 1.5 h | 8.1 h |
| Tech Debt / Refactor | 20 | 25% | 1 h | 80.5 h |
| Security Patch / Vulnerability Fix | 6 | 25% | 3 h | 31.5 h |
| Performance Tuning | 10 | 30% | 1.5 h | 51.6 h |
| Spike / Investigation (time-boxed) | 4 | 0% | 0.5 h | 17.3 h |

Notice how the fixed process hours dominate the small tickets: a configuration change is 6.6 h of
work wrapped in 1.5 h of paperwork. That ratio is the reason this column is not a percentage.

Each type carries a short rationale explaining its shape, shown in the breakdown panel when you expand a
row — useful when someone questions an estimate.

### Where these numbers came from — read this

They are **heuristics, not measurements of your team.** They were assembled from patterns that recur
widely across production support and maintenance work:

- verification and regression testing typically runs 25–35% of development effort;
- code review plus the rework it triggers, about 10–20%;
- contingency of 10–25% is standard for work with unknowns, higher for anything touching production data
  or an unfamiliar system;
- defect *investigation* dominates defect *repair* the more severe the defect is.

They will be wrong for you at first. That is expected, and it is why every number is editable and why
estimate-vs-actual tracking is built in rather than bolted on later.

---

## Effort is not duration

These are two different questions and the app answers them separately:

| | Effort | Duration |
|---|---|---|
| Unit | person-hours | calendar days |
| Answers | "how much work is this?" | "when will it be done?" |
| Drives | cost, invoices, capacity | dates, commitments, dependencies |

```
workingDays = TOTAL / (hoursPerDay × focusFactor)
elapsedDays = workingDays + blockedDays
```

**Focus factor** (65% by default) is the share of a working day genuinely spent on the issue in
front of you, once stand-ups, meetings, reviewing other people's code and context-switching are
taken out. It stretches the calendar without adding a single billable hour.

**Blocked days** is time the issue spends waiting on something outside the team — a vendor, an
environment, an approval queue.

The important property: **blocked time adds zero person-hours and zero cost.** An issue stuck five
days waiting on a third party did not consume five days of anybody's effort, and folding that wait
into the effort figure would inflate the invoice for work nobody did. There is a test asserting
exactly this, because it is the kind of thing that quietly breaks.

If you only ever quote effort, leave focus at 100% and blocked days at 0 — duration then equals
ideal days and nothing changes.

---

## Getting the numbers right for your team

1. Estimate issues as they arrive; don't tune anything yet.
2. When an issue closes, put the hours it really took into the **Actual** column.
3. After roughly twenty closed issues, open the Dashboard and read two figures:
   - **MAPE** — average error size, direction ignored. This is your **precision**.
   - **Bias** — average signed error. This is your **calibration**.
4. Act on them:

| What you see | What it means | What to do |
|---|---|---|
| High bias, low MAPE | Consistently off by a predictable margin | Easy fix — scale the type baselines in Settings |
| Low bias, high MAPE | Even-handed but wild | Break issues down further, or use PERT for the uncertain ones |
| Both high | Not yet calibrated | Keep logging actuals; check whether one issue type is the outlier |
| Both low | Well calibrated | Leave it alone |

The scatter plot makes this visible: the dashed diagonal is a perfect estimate, points above it overran,
points below came in under.

---

## Import, export, backup

| Format | Use |
|---|---|
| **CSV** | Round-trips. Export, edit in Excel, import back. Quoted fields, embedded commas and newlines all survive — there are tests for it. |
| **Excel (.xlsx)** | Three sheets: Summary, Issues, Type Catalog. For sharing, not re-importing. |
| **PDF** | A landscape summary report with totals, role breakdown and the issue table. For status packs. |
| **JSON** | Complete backup — issues, tuned settings and type catalog. Use this to move between machines or browsers. |

Data lives in `localStorage` under `effort-calculator/state`, so it survives refreshes but is tied to that
browser on that machine. **Clearing site data deletes it.** Export a JSON backup before you do anything
drastic.

---

## Project layout

```
src/
  types.ts                  Domain model — plain serialisable data
  defaults.ts               Type catalog, multiplier tables, role weights
  calc/
    effort.ts               The engine: pure functions, no React
    effort.test.ts          43 tests, incl. a hand-computed worked example
  store/
    factories.ts            Construction + localStorage load/save/migrate
    factories.test.ts       9 tests pinning the v1 -> v2 migration
    AppContext.tsx          React state, recomputes results on any change
  components/
    IssuesView.tsx          The table, per-row method switching, breakdown panel
    DashboardView.tsx       KPIs, charts, estimate-vs-actual (lazy-loaded)
    SettingsView.tsx        Catalog CRUD, multipliers, rates, role matrix
    ui.tsx                  NumberField, Modal, CategoryDot
  export/
    exporters.ts            CSV / XLSX / PDF / JSON
    exporters.test.ts       8 tests, incl. a full CSV round-trip
```

All calculation lives in `calc/effort.ts` as pure functions with no React or storage dependency —
estimates get argued about, so the arithmetic is kept readable and directly testable.

The charting library and the PDF/Excel writers are loaded on demand, which keeps the initial download to
about 78 kB gzipped instead of 350 kB.

---

## Tech

React 19 · TypeScript · Vite · Recharts · jsPDF · write-excel-file · Vitest. No backend, no telemetry, no
external requests at runtime.

## SOP & user manual

A standard operating procedure and user manual ships with the app at `public/manual/index.html`. It is
plain static HTML with no build step, copied verbatim into `dist/` and served at **`/manual/`** (also
reachable at `/sop` on Netlify). The app's header links to it.

It covers the eight-step estimation procedure, a screen-by-screen tool reference, the full model
reference with a hand-checkable worked example, governance rules for who may change what, and
troubleshooting. It is written to be printed — the stylesheet drops the navigation and breaks cleanly at
part boundaries.

When the model changes, update the manual in the same commit. If the two ever disagree, the application
is correct and the manual is a bug.

## Deploying

`npm run build` produces a fully static `dist/` containing both the app and the manual. Host it anywhere —
Netlify, GitHub Pages, S3, an internal nginx. If you serve it from a subpath, set `base` in
`vite.config.ts` first.

### Netlify

`netlify.toml` is committed and needs no further configuration:

| Setting | Value |
|---|---|
| Build command | `npm run build` |
| Publish directory | `dist` |
| Node version | 22 |

Connect the repository at [app.netlify.com](https://app.netlify.com) → **Add new site** → **Import an
existing project**, pick this repo and the branch, and deploy. Netlify reads the committed settings, so
the detected defaults can be accepted as they are.

Once deployed you get two links from one site:

```
https://<your-site>.netlify.app/          the calculator
https://<your-site>.netlify.app/manual/   the SOP & user manual
```

The catch-all rewrite to `index.html` is what makes the single-page app work on refresh. It does not
shadow the manual, because Netlify serves a file that exists on disk before applying a non-forced
redirect.
