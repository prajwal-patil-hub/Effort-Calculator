/**
 * Domain model for the Developer Effort Calculator.
 *
 * Everything here is plain data so it can be serialised to localStorage,
 * exported to JSON and fed to the pure functions in `src/calc/effort.ts`.
 */

/** How the effort for a single issue is arrived at. Chosen per issue. */
export type EstimationMethod = 'factor' | 'pert' | 'manual';

/**
 * The activities that make up a real-world estimate. Quoting only
 * `development` is the single most common cause of under-estimation, so the
 * calculator always shows the full chain.
 */
export type ActivityKey =
  | 'analysis'
  | 'design'
  | 'development'
  | 'unitTesting'
  | 'codeReview'
  | 'qaRegression'
  | 'uatSupport'
  | 'deployment'
  | 'documentation';

export const ACTIVITY_KEYS: ActivityKey[] = [
  'analysis',
  'design',
  'development',
  'unitTesting',
  'codeReview',
  'qaRegression',
  'uatSupport',
  'deployment',
  'documentation',
];

export const ACTIVITY_LABELS: Record<ActivityKey, string> = {
  analysis: 'Analysis / Investigation',
  design: 'Design',
  development: 'Development',
  unitTesting: 'Unit Testing',
  codeReview: 'Code Review & Rework',
  qaRegression: 'QA & Regression',
  uatSupport: 'UAT Support',
  deployment: 'Deployment / Release',
  documentation: 'Documentation',
};

/** Who does the work. Drives cost, since roles are charged at different rates. */
export type RoleKey = 'dev' | 'qa' | 'ba' | 'devops';

export const ROLE_KEYS: RoleKey[] = ['dev', 'qa', 'ba', 'devops'];

export type ActivityRatios = Record<ActivityKey, number>;
export type RoleSplit = Record<RoleKey, number>;

/** Broad grouping, used only for colour-coding and dashboard rollups. */
export type TypeCategory = 'bug' | 'change' | 'ops' | 'discovery';

/**
 * A kind of issue that can arrive from production, plus the baseline numbers
 * used to estimate it.
 */
export interface IssueType {
  id: string;
  name: string;
  category: TypeCategory;
  /**
   * Reference *development* hours for this type at Medium complexity, a
   * familiar codebase and a single impacted module. Every other activity is
   * expressed as a ratio of this number.
   */
  baseHours: number;
  /** Activity hours as a multiple of adjusted development hours. */
  ratios: ActivityRatios;
  /**
   * Flat process hours for this type — change control, security or
   * architecture review, audit evidence, release paperwork.
   *
   * This is deliberately NOT a ratio. Raising a change record costs roughly
   * the same whether the fix is thirty minutes or three weeks, so scaling it
   * with the size of the work systematically under-estimates small tickets
   * and over-estimates large ones.
   */
  fixedOverheadHours: number;
  /** Default contingency percentage applied on top of the activity subtotal. */
  defaultRiskBuffer: number;
  /** Short note explaining why this type's shape looks the way it does. */
  rationale: string;
  /** Built-in types can be edited or deleted, but are restorable from defaults. */
  builtIn: boolean;
}

/** One entry in a multiplier table (complexity, familiarity, impact breadth). */
export interface MultiplierLevel {
  id: string;
  label: string;
  multiplier: number;
  hint: string;
}

export interface RoleConfig {
  label: string;
  /** Cost per hour in the configured currency. 0 means "not set yet". */
  rate: number;
}

export interface Settings {
  hoursPerDay: number;
  currencyCode: string;
  currencySymbol: string;
  /**
   * Fraction of a working day actually spent on the issue in front of you,
   * after meetings, interruptions and context-switching. Converts effort
   * (person-hours) into duration (elapsed working days). It never changes the
   * effort figure itself.
   */
  focusFactor: number;
  roles: Record<RoleKey, RoleConfig>;
  /** Fraction of each activity's hours performed by each role. Rows sum to 1. */
  roleWeights: Record<ActivityKey, RoleSplit>;
  /** Role split applied to PERT and manual estimates, which have no breakdown. */
  defaultRoleMix: RoleSplit;
  /** Role split for fixed process overhead — approvals, reviews, audit trail. */
  overheadRoleMix: RoleSplit;
  complexityLevels: MultiplierLevel[];
  familiarityLevels: MultiplierLevel[];
  impactLevels: MultiplierLevel[];
  /** Experience of whoever picks the issue up. Separate from codebase familiarity. */
  skillLevels: MultiplierLevel[];
  /** How well defined the issue is — reproducibility for bugs, clarity for changes. */
  clarityLevels: MultiplierLevel[];
}

export interface Issue {
  id: string;
  /** Free-text ticket reference, e.g. "JIRA-4821" or "INC0012345". */
  reference: string;
  typeId: string;
  description: string;
  method: EstimationMethod;

  // --- Factor-driven inputs ---
  complexityId: string;
  familiarityId: string;
  impactId: string;
  /** Experience level of whoever is doing the work. Defaults to the neutral level. */
  skillId: string;
  /** How well defined the issue is. Defaults to the neutral level. */
  clarityId: string;
  /** Contingency percentage. Seeded from the issue type, then editable. */
  riskBuffer: number;

  /**
   * Calendar days the issue is expected to sit blocked — waiting on a vendor,
   * an environment, or an approval queue. Adds zero person-hours; it moves the
   * finish date, not the cost.
   */
  blockedDays: number;

  // --- Three-point (PERT) inputs, in hours ---
  optimistic: number;
  mostLikely: number;
  pessimistic: number;

  // --- Manual input, in hours ---
  manualHours: number;

  /** Hours actually spent, once known. `null` until logged. */
  actualHours: number | null;

  notes: string;
  createdAt: string;
}

/** Statistics that only a three-point estimate can produce. */
export interface PertStats {
  expected: number;
  standardDeviation: number;
  /** ~68% confidence interval (expected ± 1 SD). */
  low68: number;
  high68: number;
  /** ~95% confidence interval (expected ± 2 SD). */
  low95: number;
  high95: number;
}

/** The intermediate multipliers, surfaced so an estimate can be defended. */
export interface FactorTrace {
  baseHours: number;
  complexity: number;
  familiarity: number;
  impact: number;
  skill: number;
  clarity: number;
  adjustedDevelopmentHours: number;
}

/**
 * Elapsed time, which is a different question from effort.
 *
 * Effort is person-hours — what you cost and bill. Duration is calendar days —
 * what you promise. Blocked time inflates the second without touching the
 * first, which is exactly why they are modelled apart.
 */
export interface DurationEstimate {
  /** Effort spread over a realistic working day. */
  workingDays: number;
  /** Days spent waiting on something outside the team. */
  blockedDays: number;
  /** workingDays + blockedDays. */
  elapsedDays: number;
}

export interface EffortResult {
  method: EstimationMethod;
  /** Per-activity hours. Only the factor method produces a breakdown. */
  activities: Record<ActivityKey, number> | null;
  /** Sum of activity hours, before contingency and before fixed overhead. */
  subtotalHours: number;
  /** Hours added by the risk buffer. Applies to the variable work only. */
  riskHours: number;
  /** Flat process hours from the issue type. Not scaled, not buffered. */
  fixedOverheadHours: number;
  totalHours: number;
  totalDays: number;
  hoursByRole: RoleSplit;
  costByRole: RoleSplit;
  totalCost: number;
  pert: PertStats | null;
  factors: FactorTrace | null;
  duration: DurationEstimate;
  /** Non-fatal problems with the inputs, shown next to the row. */
  warnings: string[];
}

/** Roll-up across many issues, used by the dashboard and the exports. */
export interface PortfolioTotals {
  issueCount: number;
  totalHours: number;
  totalDays: number;
  totalCost: number;
  hoursByRole: RoleSplit;
  costByRole: RoleSplit;
  /**
   * Activity hours *before* contingency, summed over factor-driven issues
   * only. Add `contingencyHours` and `unbrokenDownHours` to reconcile this
   * with `totalHours`.
   */
  hoursByActivity: Record<ActivityKey, number>;
  /** Hours contributed by risk buffers across all factor-driven issues. */
  contingencyHours: number;
  /** Flat process hours summed across all factor-driven issues. */
  fixedOverheadHours: number;
  /**
   * Elapsed working days if every issue ran one after another. Blocked time is
   * included, so this exceeds `totalDays` whenever anything is waiting.
   */
  totalElapsedDays: number;
  /** Hours from PERT and manual issues, which have no activity breakdown. */
  unbrokenDownHours: number;
  hoursByType: { typeId: string; typeName: string; hours: number; count: number }[];
  hoursByComplexity: { label: string; hours: number; count: number }[];
}

/** How well past estimates matched reality. Needs logged actuals. */
export interface AccuracyStats {
  /** Issues that have both an estimate and a logged actual. */
  sampleSize: number;
  estimatedHours: number;
  actualHours: number;
  /** (actual - estimated) / estimated, as a percentage. Positive = overran. */
  variancePercent: number;
  /** Mean absolute percentage error across the sample. */
  mape: number;
  /** Mean signed percentage error. Positive = systematically under-estimating. */
  bias: number;
  withinTenPercent: number;
  overruns: number;
  underruns: number;
}

/** Root persisted document. `version` lets us migrate old saves safely. */
export interface PersistedState {
  version: number;
  issues: Issue[];
  issueTypes: IssueType[];
  settings: Settings;
}
