# Effort Calculator

Estimate developer effort for the issues that actually arrive from production — Sev-1 outages, change
requests, data fixes, security patches — and get a number you can defend in a meeting.

Most estimates are wrong because they only count coding time. This tool makes the whole chain visible:
investigation, design, development, unit tests, code review and rework, QA and regression, UAT support,
deployment and documentation, plus a contingency buffer. Then it rolls the list up into person-days, cost
by role, charts, and — once you log what things really took — a measure of how good your estimates are.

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
adjustedDev = TypeBaseHours × Complexity × Familiarity × ImpactBreadth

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
TOTAL    = subtotal × (1 + riskBuffer / 100)
days     = TOTAL / hoursPerDay
```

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

Medium / Familiar / 1 module is the reference point — all three multipliers are 1.00 there, which is what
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

PERT and manual rows have no activity breakdown, so they use a configurable default role mix
(60 / 25 / 10 / 5).

**Role rates start at zero on purpose.** An invented rate produces an invented cost that looks entirely
credible, so cost stays hidden until you set at least one real rate in Settings.

---

## Built-in issue types

Fourteen types ship by default. All are editable, deletable, and restorable; you can add your own.

| Type | Base dev hours | Contingency | At medium / familiar / 1 module |
|---|---|---|---|
| Bug — Sev 1 / Critical | 4 | 30% | 21.6 h |
| Bug — Sev 2 / High | 5 | 20% | 19.5 h |
| Bug — Sev 3 / Medium | 4 | 15% | 12.7 h |
| Bug — Sev 4 / Low / Cosmetic | 2 | 10% | 5.2 h |
| Hotfix / Emergency Patch | 3 | 30% | 15.2 h |
| Change Request | 16 | 15% | 48.8 h |
| Enhancement | 12 | 15% | 34.2 h |
| New Feature | 32 | 20% | 118.3 h |
| Data Fix / Correction | 3 | 25% | 13.7 h |
| Configuration Change | 2 | 15% | 6.6 h |
| Tech Debt / Refactor | 20 | 25% | 79.5 h |
| Security Patch / Vulnerability Fix | 6 | 25% | 28.5 h |
| Performance Tuning | 10 | 30% | 50.1 h |
| Spike / Investigation (time-boxed) | 4 | 0% | 16.8 h |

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
    effort.test.ts          29 tests, incl. a hand-computed worked example
  store/
    factories.ts            Construction + localStorage load/save/migrate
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

## Deploying

`npm run build` produces a fully static `dist/`. Host it anywhere — GitHub Pages, S3, an internal nginx.
If you serve it from a subpath, set `base` in `vite.config.ts` first.
