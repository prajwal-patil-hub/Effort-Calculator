/**
 * The calculation engine.
 *
 * Every function here is pure: same inputs, same outputs, no React, no
 * storage, no side effects. That is deliberate — estimates get argued about,
 * so the arithmetic needs to be readable and directly testable.
 */

import { ACTIVITY_KEYS, ROLE_KEYS } from '../types';
import type {
  AccuracyStats,
  ActivityKey,
  DurationEstimate,
  EffortResult,
  Issue,
  IssueType,
  MultiplierLevel,
  PertStats,
  PortfolioTotals,
  RoleKey,
  RoleSplit,
  Settings,
} from '../types';

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

export function emptyRoleSplit(): RoleSplit {
  return { dev: 0, qa: 0, ba: 0, devops: 0 };
}

export function emptyActivityMap(): Record<ActivityKey, number> {
  return {
    analysis: 0,
    design: 0,
    development: 0,
    unitTesting: 0,
    codeReview: 0,
    qaRegression: 0,
    uatSupport: 0,
    deployment: 0,
    documentation: 0,
  };
}

/** Coerce anything user-typed into a finite, non-negative number. */
function safeNumber(value: unknown, fallback = 0): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return n;
}

/** Round to two decimals so displayed hours do not show float noise. */
export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function findLevel(levels: MultiplierLevel[], id: string): MultiplierLevel | undefined {
  return levels.find((l) => l.id === id);
}

/**
 * Rows of the role-weight matrix are meant to sum to 1. A user editing them in
 * Settings can easily break that, so we normalise rather than silently losing
 * or inventing hours. A row of all zeros falls back to the developer.
 */
function normaliseSplit(split: RoleSplit): RoleSplit {
  const total = ROLE_KEYS.reduce((sum, r) => sum + safeNumber(split[r]), 0);
  if (total <= 0) return { dev: 1, qa: 0, ba: 0, devops: 0 };
  const out = emptyRoleSplit();
  for (const r of ROLE_KEYS) out[r] = safeNumber(split[r]) / total;
  return out;
}

/* ------------------------------------------------------------------ */
/* Method B — three-point (PERT)                                       */
/* ------------------------------------------------------------------ */

/**
 * Beta-distribution approximation used in PERT:
 *
 *   expected = (optimistic + 4 × mostLikely + pessimistic) / 6
 *   sd       = (pessimistic − optimistic) / 6
 *
 * The standard deviation is what makes this method worth using: it turns
 * "about three days" into "three days, and here is how wrong that could be".
 */
export function calculatePert(optimistic: number, mostLikely: number, pessimistic: number): PertStats {
  const o = safeNumber(optimistic);
  const m = safeNumber(mostLikely);
  const p = safeNumber(pessimistic);

  const expected = (o + 4 * m + p) / 6;
  const standardDeviation = Math.max(0, (p - o) / 6);

  return {
    expected,
    standardDeviation,
    low68: Math.max(0, expected - standardDeviation),
    high68: expected + standardDeviation,
    low95: Math.max(0, expected - 2 * standardDeviation),
    high95: expected + 2 * standardDeviation,
  };
}

/* ------------------------------------------------------------------ */
/* Role and cost allocation                                            */
/* ------------------------------------------------------------------ */

/** Distribute per-activity hours across roles using the settings matrix. */
export function allocateActivityHoursToRoles(
  activities: Record<ActivityKey, number>,
  settings: Settings,
): RoleSplit {
  const hours = emptyRoleSplit();
  for (const activity of ACTIVITY_KEYS) {
    const activityHours = safeNumber(activities[activity]);
    if (activityHours === 0) continue;
    const split = normaliseSplit(settings.roleWeights[activity] ?? settings.defaultRoleMix);
    for (const role of ROLE_KEYS) hours[role] += activityHours * split[role];
  }
  return hours;
}

/** Distribute a single total across roles — used by PERT and manual rows. */
export function allocateTotalHoursToRoles(totalHours: number, settings: Settings): RoleSplit {
  const split = normaliseSplit(settings.defaultRoleMix);
  const hours = emptyRoleSplit();
  for (const role of ROLE_KEYS) hours[role] = safeNumber(totalHours) * split[role];
  return hours;
}

export function costFromRoleHours(hoursByRole: RoleSplit, settings: Settings): RoleSplit {
  const cost = emptyRoleSplit();
  for (const role of ROLE_KEYS) {
    cost[role] = safeNumber(hoursByRole[role]) * safeNumber(settings.roles[role]?.rate);
  }
  return cost;
}

export function sumSplit(split: RoleSplit): number {
  return ROLE_KEYS.reduce((sum, r) => sum + safeNumber(split[r]), 0);
}

/** True when no role has a rate configured, so cost figures are meaningless. */
export function ratesAreUnset(settings: Settings): boolean {
  return ROLE_KEYS.every((r) => safeNumber(settings.roles[r]?.rate) === 0);
}

/* ------------------------------------------------------------------ */
/* Duration — a different question from effort                         */
/* ------------------------------------------------------------------ */

/**
 * Convert effort into elapsed time.
 *
 *   workingDays = totalHours / (hoursPerDay × focusFactor)
 *   elapsedDays = workingDays + blockedDays
 *
 * Effort answers "how much work is this?" and is what you cost. Duration
 * answers "when is it done?" and is what you promise. They are computed apart
 * on purpose: an issue stuck five days waiting on a vendor costs zero extra
 * person-hours but still moves the date. Folding wait time into effort would
 * inflate the invoice for work nobody did.
 */
export function calculateDuration(
  totalHours: number,
  blockedDays: number,
  settings: Settings,
): DurationEstimate {
  const hoursPerDay = safeNumber(settings.hoursPerDay, 8) || 8;
  // Guard the divisor: a focus factor of 0 would otherwise mean "never done".
  const focus = Math.min(1, safeNumber(settings.focusFactor, 1) || 1);
  const blocked = safeNumber(blockedDays);

  const workingDays = safeNumber(totalHours) / (hoursPerDay * focus);

  return {
    workingDays,
    blockedDays: blocked,
    elapsedDays: workingDays + blocked,
  };
}

/* ------------------------------------------------------------------ */
/* The main entry point                                                */
/* ------------------------------------------------------------------ */

/**
 * Estimate a single issue.
 *
 * Factor method:
 *   adjustedDev = baseHours × complexity × familiarity × impact × skill × clarity
 *   activity_i  = adjustedDev × ratio_i          (development's ratio is 1)
 *   subtotal    = Σ activity_i
 *   total       = subtotal × (1 + riskBuffer/100) + fixedOverheadHours
 *
 * Two things about that last line are deliberate:
 *
 *   - Fixed overhead is *added*, not scaled. Raising a change record costs the
 *     same whether the fix is thirty minutes or three weeks.
 *   - Contingency does *not* apply to it. A buffer covers unknowns in the
 *     work; the approval paperwork is a known, fixed quantity.
 *
 * PERT and manual methods produce a total directly and therefore have no
 * activity breakdown; their role split comes from `settings.defaultRoleMix`.
 */
export function calculateIssueEffort(
  issue: Issue,
  issueType: IssueType | undefined,
  settings: Settings,
): EffortResult {
  const warnings: string[] = [];
  const hoursPerDay = safeNumber(settings.hoursPerDay, 8) || 8;

  let activities: Record<ActivityKey, number> | null = null;
  let subtotalHours = 0;
  let riskHours = 0;
  let fixedOverheadHours = 0;
  let totalHours = 0;
  let pert: PertStats | null = null;
  let factors: EffortResult['factors'] = null;

  if (issue.method === 'factor') {
    if (!issueType) {
      warnings.push('Issue type not found — this row cannot be estimated.');
    } else {
      const complexity = findLevel(settings.complexityLevels, issue.complexityId);
      const familiarity = findLevel(settings.familiarityLevels, issue.familiarityId);
      const impact = findLevel(settings.impactLevels, issue.impactId);
      const skill = findLevel(settings.skillLevels, issue.skillId);
      const clarity = findLevel(settings.clarityLevels, issue.clarityId);

      if (!complexity) warnings.push('Complexity level missing — treated as ×1.');
      if (!familiarity) warnings.push('Familiarity level missing — treated as ×1.');
      if (!impact) warnings.push('Impact level missing — treated as ×1.');
      // Skill and clarity are newer than the rest of the model, so a document
      // saved before they existed simply has no value for them. Treating that
      // as ×1 keeps every older estimate exactly as it was.
      const cMul = complexity ? safeNumber(complexity.multiplier, 1) : 1;
      const fMul = familiarity ? safeNumber(familiarity.multiplier, 1) : 1;
      const iMul = impact ? safeNumber(impact.multiplier, 1) : 1;
      const sMul = skill ? safeNumber(skill.multiplier, 1) : 1;
      const qMul = clarity ? safeNumber(clarity.multiplier, 1) : 1;
      const baseHours = safeNumber(issueType.baseHours);

      const adjustedDevelopmentHours = baseHours * cMul * fMul * iMul * sMul * qMul;

      activities = emptyActivityMap();
      for (const key of ACTIVITY_KEYS) {
        activities[key] = adjustedDevelopmentHours * safeNumber(issueType.ratios[key]);
      }

      subtotalHours = ACTIVITY_KEYS.reduce((sum, k) => sum + activities![k], 0);
      riskHours = subtotalHours * (safeNumber(issue.riskBuffer) / 100);
      fixedOverheadHours = safeNumber(issueType.fixedOverheadHours);
      totalHours = subtotalHours + riskHours + fixedOverheadHours;

      factors = {
        baseHours,
        complexity: cMul,
        familiarity: fMul,
        impact: iMul,
        skill: sMul,
        clarity: qMul,
        adjustedDevelopmentHours,
      };

      if (baseHours === 0 && fixedOverheadHours === 0) {
        warnings.push('This issue type has a baseline of 0 hours.');
      }
    }
  } else if (issue.method === 'pert') {
    const o = safeNumber(issue.optimistic);
    const m = safeNumber(issue.mostLikely);
    const p = safeNumber(issue.pessimistic);

    if (o > m || m > p) {
      warnings.push('Expected Optimistic ≤ Most Likely ≤ Pessimistic — check the inputs.');
    }
    if (o === 0 && m === 0 && p === 0) {
      warnings.push('No three-point values entered yet.');
    }

    pert = calculatePert(o, m, p);
    subtotalHours = pert.expected;
    riskHours = 0;
    totalHours = pert.expected;
  } else {
    const manual = safeNumber(issue.manualHours);
    if (manual === 0) warnings.push('No manual hours entered yet.');
    subtotalHours = manual;
    riskHours = 0;
    totalHours = manual;
  }

  // Every hour has to reach a role, or cost silently understates the estimate.
  // There are two differently-shaped components to place:
  //
  //   - the variable work plus its contingency, spread across the activity
  //     matrix (contingency pro-rata, so the role mix is unchanged);
  //   - the fixed process overhead, which is approval and paperwork rather
  //     than any of the nine activities, so it gets its own mix.
  let hoursByRole: RoleSplit;
  if (activities) {
    const variableWithRisk = subtotalHours + riskHours;
    const scale = subtotalHours > 0 ? variableWithRisk / subtotalHours : 1;
    const scaled = emptyActivityMap();
    for (const key of ACTIVITY_KEYS) scaled[key] = activities[key] * scale;
    hoursByRole = allocateActivityHoursToRoles(scaled, settings);

    if (fixedOverheadHours > 0) {
      const overheadSplit = normaliseSplit(settings.overheadRoleMix ?? settings.defaultRoleMix);
      for (const role of ROLE_KEYS) hoursByRole[role] += fixedOverheadHours * overheadSplit[role];
    }
  } else {
    hoursByRole = allocateTotalHoursToRoles(totalHours, settings);
  }
  const costByRole = costFromRoleHours(hoursByRole, settings);

  return {
    method: issue.method,
    activities,
    subtotalHours,
    riskHours,
    fixedOverheadHours,
    totalHours,
    totalDays: totalHours / hoursPerDay,
    hoursByRole,
    costByRole,
    totalCost: sumSplit(costByRole),
    pert,
    factors,
    duration: calculateDuration(totalHours, issue.blockedDays, settings),
    warnings,
  };
}

/* ------------------------------------------------------------------ */
/* Roll-ups                                                            */
/* ------------------------------------------------------------------ */

export function calculatePortfolioTotals(
  issues: Issue[],
  results: Map<string, EffortResult>,
  issueTypes: IssueType[],
  settings: Settings,
): PortfolioTotals {
  const hoursByRole = emptyRoleSplit();
  const costByRole = emptyRoleSplit();
  const hoursByActivity = emptyActivityMap();
  const typeBuckets = new Map<string, { typeId: string; typeName: string; hours: number; count: number }>();
  const complexityBuckets = new Map<string, { label: string; hours: number; count: number }>();

  let totalHours = 0;
  let totalCost = 0;
  let contingencyHours = 0;
  let fixedOverheadHours = 0;
  let unbrokenDownHours = 0;
  let totalElapsedDays = 0;

  for (const issue of issues) {
    const result = results.get(issue.id);
    if (!result) continue;

    totalHours += result.totalHours;
    totalCost += result.totalCost;
    totalElapsedDays += result.duration.elapsedDays;

    for (const role of ROLE_KEYS) {
      hoursByRole[role] += result.hoursByRole[role];
      costByRole[role] += result.costByRole[role];
    }

    if (result.activities) {
      for (const key of ACTIVITY_KEYS) hoursByActivity[key] += result.activities[key];
      contingencyHours += result.riskHours;
      fixedOverheadHours += result.fixedOverheadHours;
    } else {
      unbrokenDownHours += result.totalHours;
    }

    const type = issueTypes.find((t) => t.id === issue.typeId);
    const typeName = type?.name ?? 'Unknown type';
    const typeBucket = typeBuckets.get(issue.typeId) ?? {
      typeId: issue.typeId,
      typeName,
      hours: 0,
      count: 0,
    };
    typeBucket.hours += result.totalHours;
    typeBucket.count += 1;
    typeBuckets.set(issue.typeId, typeBucket);

    // Only factor-driven rows have a meaningful complexity setting.
    if (issue.method === 'factor') {
      const level = findLevel(settings.complexityLevels, issue.complexityId);
      const label = level?.label ?? 'Unknown';
      const bucket = complexityBuckets.get(label) ?? { label, hours: 0, count: 0 };
      bucket.hours += result.totalHours;
      bucket.count += 1;
      complexityBuckets.set(label, bucket);
    }
  }

  const hoursPerDay = safeNumber(settings.hoursPerDay, 8) || 8;

  return {
    issueCount: issues.length,
    totalHours,
    totalDays: totalHours / hoursPerDay,
    totalCost,
    hoursByRole,
    costByRole,
    hoursByActivity,
    contingencyHours,
    fixedOverheadHours,
    unbrokenDownHours,
    totalElapsedDays,
    hoursByType: [...typeBuckets.values()].sort((a, b) => b.hours - a.hours),
    hoursByComplexity: [...complexityBuckets.values()].sort((a, b) => b.hours - a.hours),
  };
}

/* ------------------------------------------------------------------ */
/* Estimate vs actual                                                  */
/* ------------------------------------------------------------------ */

/**
 * Compare estimates against logged actuals.
 *
 * Two different numbers matter here and they are easy to confuse:
 *
 *   MAPE — mean *absolute* percentage error. How far off you are, ignoring
 *          direction. Measures precision.
 *   Bias — mean *signed* percentage error. Whether you are consistently high
 *          or low. Measures calibration.
 *
 * A team can have a terrible MAPE with near-zero bias (wild but even-handed
 * guesses), or an excellent MAPE with a strong positive bias (consistently
 * optimistic by a predictable margin — the easier problem to fix, because you
 * can simply raise the baselines).
 */
export function calculateAccuracy(issues: Issue[], results: Map<string, EffortResult>): AccuracyStats {
  let sampleSize = 0;
  let estimatedHours = 0;
  let actualHours = 0;
  let absolutePercentSum = 0;
  let signedPercentSum = 0;
  let withinTenPercent = 0;
  let overruns = 0;
  let underruns = 0;

  for (const issue of issues) {
    if (issue.actualHours === null || issue.actualHours === undefined) continue;
    const result = results.get(issue.id);
    if (!result || result.totalHours <= 0) continue;

    const actual = safeNumber(issue.actualHours);
    const estimated = result.totalHours;

    sampleSize += 1;
    estimatedHours += estimated;
    actualHours += actual;

    const signedError = ((actual - estimated) / estimated) * 100;
    signedPercentSum += signedError;
    absolutePercentSum += Math.abs(signedError);

    if (Math.abs(signedError) <= 10) withinTenPercent += 1;
    if (signedError > 10) overruns += 1;
    if (signedError < -10) underruns += 1;
  }

  return {
    sampleSize,
    estimatedHours,
    actualHours,
    variancePercent: estimatedHours > 0 ? ((actualHours - estimatedHours) / estimatedHours) * 100 : 0,
    mape: sampleSize > 0 ? absolutePercentSum / sampleSize : 0,
    bias: sampleSize > 0 ? signedPercentSum / sampleSize : 0,
    withinTenPercent,
    overruns,
    underruns,
  };
}

/* ------------------------------------------------------------------ */
/* Formatting                                                          */
/* ------------------------------------------------------------------ */

export function formatHours(hours: number): string {
  return `${round2(hours).toLocaleString(undefined, { maximumFractionDigits: 2 })} h`;
}

export function formatDays(hours: number, hoursPerDay: number): string {
  const days = hours / (hoursPerDay || 8);
  return `${round2(days).toLocaleString(undefined, { maximumFractionDigits: 2 })} d`;
}

export function formatCurrency(amount: number, settings: Settings): string {
  const rounded = Math.round(amount);
  return `${settings.currencySymbol}${rounded.toLocaleString()}`;
}

export function formatPercent(value: number, digits = 1): string {
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(digits)}%`;
}

/** Role display order and labels, resolved from settings. */
export function roleEntries(settings: Settings): { key: RoleKey; label: string; rate: number }[] {
  return ROLE_KEYS.map((key) => ({
    key,
    label: settings.roles[key]?.label ?? key,
    rate: safeNumber(settings.roles[key]?.rate),
  }));
}
