/**
 * Seed data for the calculator.
 *
 * IMPORTANT — read before trusting these numbers:
 *
 * The baselines below are *heuristics*, assembled from patterns that recur
 * widely across production support and maintenance teams:
 *
 *   - verification and regression testing typically consumes 25-35% of
 *     development effort;
 *   - code review plus the rework it triggers runs about 10-20%;
 *   - contingency of 10-25% is standard practice for work with unknowns
 *     (higher for anything touching production data or an unfamiliar system);
 *   - defect *investigation* dominates defect *repair* the more severe the
 *     defect is - a Sev-1 is often minutes of code after hours of tracing.
 *
 * They are NOT measurements of your team. They will be wrong for you at first.
 * Every number here is editable in Settings, and the Estimated-vs-Actual view
 * exists so that after ~20 closed issues you can replace guesses with your own
 * observed figures.
 */

import type {
  ActivityRatios,
  IssueType,
  MultiplierLevel,
  RoleSplit,
  Settings,
} from './types';

export const STORAGE_KEY = 'effort-calculator/state';
export const SCHEMA_VERSION = 1;

/**
 * Build an activity ratio set. `development` is always 1 by definition - it is
 * the unit that every other activity is measured against.
 */
function ratios(r: Omit<ActivityRatios, 'development'>): ActivityRatios {
  return { ...r, development: 1 };
}

export const DEFAULT_ISSUE_TYPES: IssueType[] = [
  {
    id: 'bug-sev1',
    name: 'Bug — Sev 1 / Critical',
    category: 'bug',
    baseHours: 4,
    ratios: ratios({
      analysis: 1.0,
      design: 0.15,
      unitTesting: 0.35,
      codeReview: 0.25,
      qaRegression: 0.6,
      uatSupport: 0.15,
      deployment: 0.4,
      documentation: 0.25,
    }),
    defaultRiskBuffer: 30,
    rationale:
      'Service is down or unusable. The fix is often small; finding it is not. Analysis matches development 1:1, the release path is out-of-band, and a root-cause document is expected afterwards.',
    builtIn: true,
  },
  {
    id: 'bug-sev2',
    name: 'Bug — Sev 2 / High',
    category: 'bug',
    baseHours: 5,
    ratios: ratios({
      analysis: 0.75,
      design: 0.15,
      unitTesting: 0.3,
      codeReview: 0.2,
      qaRegression: 0.5,
      uatSupport: 0.1,
      deployment: 0.15,
      documentation: 0.1,
    }),
    defaultRiskBuffer: 20,
    rationale:
      'Major function broken with a painful or no workaround. Still investigation-heavy, but it rides the normal release train rather than an emergency one.',
    builtIn: true,
  },
  {
    id: 'bug-sev3',
    name: 'Bug — Sev 3 / Medium',
    category: 'bug',
    baseHours: 4,
    ratios: ratios({
      analysis: 0.5,
      design: 0.1,
      unitTesting: 0.3,
      codeReview: 0.2,
      qaRegression: 0.45,
      uatSupport: 0.05,
      deployment: 0.1,
      documentation: 0.05,
    }),
    defaultRiskBuffer: 15,
    rationale:
      'Reproducible defect with a workaround available. Reproduction steps are usually reliable, so investigation is roughly half of development.',
    builtIn: true,
  },
  {
    id: 'bug-sev4',
    name: 'Bug — Sev 4 / Low / Cosmetic',
    category: 'bug',
    baseHours: 2,
    ratios: ratios({
      analysis: 0.3,
      design: 0.05,
      unitTesting: 0.25,
      codeReview: 0.2,
      qaRegression: 0.4,
      uatSupport: 0,
      deployment: 0.1,
      documentation: 0.05,
    }),
    defaultRiskBuffer: 10,
    rationale:
      'Typos, alignment, minor wording. The fix is trivial, but it still has to be reviewed, regression-tested and shipped — which is why it is never actually "five minutes".',
    builtIn: true,
  },
  {
    id: 'hotfix',
    name: 'Hotfix / Emergency Patch',
    category: 'ops',
    baseHours: 3,
    ratios: ratios({
      analysis: 0.6,
      design: 0.1,
      unitTesting: 0.3,
      codeReview: 0.3,
      qaRegression: 0.5,
      uatSupport: 0.2,
      deployment: 0.6,
      documentation: 0.3,
    }),
    defaultRiskBuffer: 30,
    rationale:
      'Out-of-band production release. The process overhead — approvals, change record, coordinated deploy, verification, comms — outweighs the code change itself.',
    builtIn: true,
  },
  {
    id: 'change-request',
    name: 'Change Request',
    category: 'change',
    baseHours: 16,
    ratios: ratios({
      analysis: 0.25,
      design: 0.2,
      unitTesting: 0.3,
      codeReview: 0.15,
      qaRegression: 0.4,
      uatSupport: 0.15,
      deployment: 0.1,
      documentation: 0.1,
    }),
    defaultRiskBuffer: 15,
    rationale:
      'A requested modification to agreed behaviour. The requirement is known up front, so analysis is light relative to a defect — but UAT sign-off is expected because a stakeholder asked for it.',
    builtIn: true,
  },
  {
    id: 'enhancement',
    name: 'Enhancement',
    category: 'change',
    baseHours: 12,
    ratios: ratios({
      analysis: 0.2,
      design: 0.2,
      unitTesting: 0.3,
      codeReview: 0.15,
      qaRegression: 0.35,
      uatSupport: 0.1,
      deployment: 0.08,
      documentation: 0.1,
    }),
    defaultRiskBuffer: 15,
    rationale:
      'Improvement to something that already works. Existing code and tests give a head start, so the whole shape is lighter than a new feature.',
    builtIn: true,
  },
  {
    id: 'new-feature',
    name: 'New Feature',
    category: 'change',
    baseHours: 32,
    ratios: ratios({
      analysis: 0.3,
      design: 0.35,
      unitTesting: 0.35,
      codeReview: 0.18,
      qaRegression: 0.45,
      uatSupport: 0.2,
      deployment: 0.1,
      documentation: 0.15,
    }),
    defaultRiskBuffer: 20,
    rationale:
      'Net-new capability. Design carries real weight here, and both UAT and documentation are unavoidable because nobody has seen this behaviour before.',
    builtIn: true,
  },
  {
    id: 'data-fix',
    name: 'Data Fix / Correction',
    category: 'ops',
    baseHours: 3,
    ratios: ratios({
      analysis: 0.8,
      design: 0.2,
      unitTesting: 0.2,
      codeReview: 0.3,
      qaRegression: 0.4,
      uatSupport: 0.15,
      deployment: 0.35,
      documentation: 0.25,
    }),
    defaultRiskBuffer: 25,
    rationale:
      'Correcting production data. Establishing the blast radius is most of the work, the script gets four-eyes review, and a rollback plan plus an audit trail are mandatory. Cheap to write, expensive to get wrong.',
    builtIn: true,
  },
  {
    id: 'config-change',
    name: 'Configuration Change',
    category: 'ops',
    baseHours: 2,
    ratios: ratios({
      analysis: 0.4,
      design: 0.1,
      unitTesting: 0.1,
      codeReview: 0.25,
      qaRegression: 0.3,
      uatSupport: 0.1,
      deployment: 0.4,
      documentation: 0.2,
    }),
    defaultRiskBuffer: 15,
    rationale:
      'A flag, threshold or endpoint change. Almost no development, but it is deployment- and verification-dominated — and it needs to be recorded so the next person knows why the value changed.',
    builtIn: true,
  },
  {
    id: 'tech-debt',
    name: 'Tech Debt / Refactor',
    category: 'change',
    baseHours: 20,
    ratios: ratios({
      analysis: 0.3,
      design: 0.3,
      unitTesting: 0.5,
      codeReview: 0.25,
      qaRegression: 0.6,
      uatSupport: 0.05,
      deployment: 0.08,
      documentation: 0.1,
    }),
    defaultRiskBuffer: 25,
    rationale:
      'Behaviour must not change, which makes proving it the expensive part. Unit testing and regression are the highest of any type; UAT is minimal because users should notice nothing.',
    builtIn: true,
  },
  {
    id: 'security-patch',
    name: 'Security Patch / Vulnerability Fix',
    category: 'ops',
    baseHours: 6,
    ratios: ratios({
      analysis: 0.6,
      design: 0.2,
      unitTesting: 0.35,
      codeReview: 0.4,
      qaRegression: 0.55,
      uatSupport: 0.1,
      deployment: 0.3,
      documentation: 0.3,
    }),
    defaultRiskBuffer: 25,
    rationale:
      'Dependency upgrades and vulnerability remediation. Review is the heaviest of any type because a wrong fix is worse than none, and evidence has to be documented for audit.',
    builtIn: true,
  },
  {
    id: 'performance',
    name: 'Performance Tuning',
    category: 'ops',
    baseHours: 10,
    ratios: ratios({
      analysis: 1.0,
      design: 0.25,
      unitTesting: 0.25,
      codeReview: 0.2,
      qaRegression: 0.7,
      uatSupport: 0.1,
      deployment: 0.15,
      documentation: 0.2,
    }),
    defaultRiskBuffer: 30,
    rationale:
      'Profiling and measurement equal development effort, and verification means load testing rather than functional testing. High contingency: the first bottleneck you find is rarely the only one.',
    builtIn: true,
  },
  {
    id: 'spike',
    name: 'Spike / Investigation (time-boxed)',
    category: 'discovery',
    baseHours: 4,
    ratios: ratios({
      analysis: 2.0,
      design: 0.5,
      unitTesting: 0,
      codeReview: 0.1,
      qaRegression: 0,
      uatSupport: 0,
      deployment: 0,
      documentation: 0.6,
    }),
    defaultRiskBuffer: 0,
    rationale:
      'Deliberately time-boxed research. The deliverable is a recommendation, not shippable code — hence heavy analysis and documentation, no QA, and no contingency (you stop when the box runs out).',
    builtIn: true,
  },
];

export const DEFAULT_COMPLEXITY_LEVELS: MultiplierLevel[] = [
  { id: 'trivial', label: 'Trivial', multiplier: 0.5, hint: 'One-line change, obvious location, no logic to reason about.' },
  { id: 'low', label: 'Low', multiplier: 0.75, hint: 'Single file or component, well-understood pattern already used nearby.' },
  { id: 'medium', label: 'Medium', multiplier: 1.0, hint: 'The reference point. A few files, some business logic, normal care needed.' },
  { id: 'high', label: 'High', multiplier: 1.75, hint: 'Non-obvious logic, concurrency, tricky edge cases, or a shaky test story.' },
  { id: 'very-high', label: 'Very High', multiplier: 3.0, hint: 'Architectural reasoning, distributed behaviour, or nobody is sure it is even possible yet.' },
];

export const DEFAULT_FAMILIARITY_LEVELS: MultiplierLevel[] = [
  { id: 'expert', label: 'Expert — wrote it', multiplier: 0.8, hint: 'You built this area and still remember why.' },
  { id: 'familiar', label: 'Familiar', multiplier: 1.0, hint: 'The reference point. Worked in it before, know where things live.' },
  { id: 'some', label: 'Some exposure', multiplier: 1.3, hint: 'Seen it in passing. Expect real time spent reading before writing.' },
  { id: 'unfamiliar', label: 'New / legacy / undocumented', multiplier: 1.8, hint: 'No prior context, no docs, possibly no original author still around.' },
];

export const DEFAULT_IMPACT_LEVELS: MultiplierLevel[] = [
  { id: 'single', label: '1 module', multiplier: 1.0, hint: 'The reference point. Change is contained in one component.' },
  { id: 'few', label: '2–3 modules', multiplier: 1.3, hint: 'Coordinated edits, and integration points that need re-testing.' },
  { id: 'several', label: '4–6 modules', multiplier: 1.65, hint: 'Wide blast radius, several owners to align with.' },
  { id: 'cross-system', label: '7+ / cross-system', multiplier: 2.1, hint: 'Crosses service or team boundaries. Coordination starts to cost more than code.' },
];

/**
 * Which role performs each activity. Rows are fractions and should sum to 1;
 * the calculator normalises them defensively if they do not.
 */
export const DEFAULT_ROLE_WEIGHTS: Settings['roleWeights'] = {
  analysis: { dev: 0.5, qa: 0, ba: 0.5, devops: 0 },
  design: { dev: 1, qa: 0, ba: 0, devops: 0 },
  development: { dev: 1, qa: 0, ba: 0, devops: 0 },
  unitTesting: { dev: 1, qa: 0, ba: 0, devops: 0 },
  codeReview: { dev: 1, qa: 0, ba: 0, devops: 0 },
  qaRegression: { dev: 0, qa: 1, ba: 0, devops: 0 },
  uatSupport: { dev: 0, qa: 0.5, ba: 0.5, devops: 0 },
  deployment: { dev: 0.2, qa: 0, ba: 0, devops: 0.8 },
  documentation: { dev: 0.5, qa: 0, ba: 0.5, devops: 0 },
};

/** Applied to PERT and manual estimates, which carry no activity breakdown. */
export const DEFAULT_ROLE_MIX: RoleSplit = { dev: 0.6, qa: 0.25, ba: 0.1, devops: 0.05 };

export const CURRENCY_PRESETS = [
  { code: 'INR', symbol: '₹' },
  { code: 'USD', symbol: '$' },
  { code: 'EUR', symbol: '€' },
  { code: 'GBP', symbol: '£' },
  { code: 'AUD', symbol: 'A$' },
  { code: 'SGD', symbol: 'S$' },
];

export const DEFAULT_SETTINGS: Settings = {
  hoursPerDay: 8,
  currencyCode: 'INR',
  currencySymbol: '₹',
  // Rates start at zero deliberately. Inventing a plausible-looking rate would
  // produce plausible-looking costs that mean nothing.
  roles: {
    dev: { label: 'Developer', rate: 0 },
    qa: { label: 'QA Engineer', rate: 0 },
    ba: { label: 'Business Analyst', rate: 0 },
    devops: { label: 'DevOps Engineer', rate: 0 },
  },
  roleWeights: DEFAULT_ROLE_WEIGHTS,
  defaultRoleMix: DEFAULT_ROLE_MIX,
  complexityLevels: DEFAULT_COMPLEXITY_LEVELS,
  familiarityLevels: DEFAULT_FAMILIARITY_LEVELS,
  impactLevels: DEFAULT_IMPACT_LEVELS,
};

export const DEFAULT_COMPLEXITY_ID = 'medium';
export const DEFAULT_FAMILIARITY_ID = 'familiar';
export const DEFAULT_IMPACT_ID = 'single';
