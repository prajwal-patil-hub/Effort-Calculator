import { describe, expect, it } from 'vitest';

import {
  DEFAULT_ISSUE_TYPES,
  DEFAULT_SETTINGS,
} from '../defaults';
import { ACTIVITY_KEYS, ROLE_KEYS } from '../types';
import type { Issue, IssueType, Settings } from '../types';
import {
  calculateAccuracy,
  calculateIssueEffort,
  calculatePert,
  calculatePortfolioTotals,
  sumSplit,
} from './effort';

const settings: Settings = DEFAULT_SETTINGS;

function typeById(id: string): IssueType {
  const t = DEFAULT_ISSUE_TYPES.find((x) => x.id === id);
  if (!t) throw new Error(`missing test fixture type ${id}`);
  return t;
}

function makeIssue(overrides: Partial<Issue> = {}): Issue {
  return {
    id: 'i1',
    reference: 'TEST-1',
    typeId: 'bug-sev3',
    description: 'test issue',
    method: 'factor',
    complexityId: 'medium',
    familiarityId: 'familiar',
    impactId: 'single',
    skillId: 'senior',
    clarityId: 'clear',
    riskBuffer: 15,
    blockedDays: 0,
    optimistic: 0,
    mostLikely: 0,
    pessimistic: 0,
    manualHours: 0,
    actualHours: null,
    notes: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('factor-driven estimation', () => {
  /**
   * Worked by hand so a regression in the formula is caught immediately.
   *
   * Bug - Sev 3: base 4h, all multipliers x1, risk buffer 15%.
   * Ratios sum: 0.5 + 0.1 + 1 + 0.3 + 0.2 + 0.45 + 0.05 + 0.1 + 0.05 = 2.75
   *   subtotal      = 4 x 2.75 = 11
   *   risk          = 11 x 0.15 = 1.65
   *   fixed process = 0.5   (flat - not scaled, not buffered)
   *   total         = 13.15  ->  1.64375 days at 8h/day
   */
  it('matches a hand-computed example', () => {
    const result = calculateIssueEffort(makeIssue(), typeById('bug-sev3'), settings);

    expect(result.factors?.adjustedDevelopmentHours).toBeCloseTo(4, 10);
    expect(result.activities?.development).toBeCloseTo(4, 10);
    expect(result.activities?.analysis).toBeCloseTo(2, 10);
    expect(result.activities?.qaRegression).toBeCloseTo(1.8, 10);
    expect(result.subtotalHours).toBeCloseTo(11, 10);
    expect(result.riskHours).toBeCloseTo(1.65, 10);
    expect(result.fixedOverheadHours).toBeCloseTo(0.5, 10);
    expect(result.totalHours).toBeCloseTo(13.15, 10);
    expect(result.totalDays).toBeCloseTo(1.64375, 10);
    expect(result.warnings).toHaveLength(0);
  });

  it('applies the three multipliers multiplicatively', () => {
    const result = calculateIssueEffort(
      makeIssue({ complexityId: 'high', familiarityId: 'unfamiliar', impactId: 'few' }),
      typeById('bug-sev3'),
      settings,
    );

    // 4 base x 1.75 complexity x 1.8 familiarity x 1.3 impact = 16.38
    expect(result.factors?.adjustedDevelopmentHours).toBeCloseTo(16.38, 10);
    expect(result.subtotalHours).toBeCloseTo(16.38 * 2.75, 8);
  });

  it('allocates every hour, including contingency, to a role', () => {
    const result = calculateIssueEffort(makeIssue(), typeById('bug-sev3'), settings);

    // The regression this guards: contingency used to be omitted from the role
    // split, which silently understated cost by the buffer percentage.
    expect(sumSplit(result.hoursByRole)).toBeCloseTo(result.totalHours, 8);
    // Variable work x contingency via the activity matrix, plus the flat
    // 0.5 h of process overhead via its own mix (0.4/0.1/0.3/0.2).
    expect(result.hoursByRole.dev).toBeCloseTo(7.58 * 1.15 + 0.5 * 0.4, 8);
    expect(result.hoursByRole.qa).toBeCloseTo(1.9 * 1.15 + 0.5 * 0.1, 8);
    expect(result.hoursByRole.ba).toBeCloseTo(1.2 * 1.15 + 0.5 * 0.3, 8);
    expect(result.hoursByRole.devops).toBeCloseTo(0.32 * 1.15 + 0.5 * 0.2, 8);
  });

  it('produces zero cost while role rates are unset', () => {
    const result = calculateIssueEffort(makeIssue(), typeById('bug-sev3'), settings);
    expect(result.totalCost).toBe(0);
  });

  it('costs each role at its own rate', () => {
    const paid: Settings = {
      ...settings,
      roles: {
        dev: { label: 'Developer', rate: 100 },
        qa: { label: 'QA Engineer', rate: 50 },
        ba: { label: 'Business Analyst', rate: 80 },
        devops: { label: 'DevOps Engineer', rate: 120 },
      },
    };
    const result = calculateIssueEffort(makeIssue(), typeById('bug-sev3'), paid);

    const expected =
      (7.58 * 1.15 + 0.5 * 0.4) * 100 +
      (1.9 * 1.15 + 0.5 * 0.1) * 50 +
      (1.2 * 1.15 + 0.5 * 0.3) * 80 +
      (0.32 * 1.15 + 0.5 * 0.2) * 120;
    expect(result.totalCost).toBeCloseTo(expected, 6);
  });

  it('warns and yields zero when the issue type is missing', () => {
    const result = calculateIssueEffort(makeIssue({ typeId: 'nope' }), undefined, settings);
    expect(result.totalHours).toBe(0);
    expect(result.warnings.join(' ')).toContain('type not found');
  });

  it('treats an unknown multiplier level as x1 and warns', () => {
    const result = calculateIssueEffort(
      makeIssue({ complexityId: 'deleted-level' }),
      typeById('bug-sev3'),
      settings,
    );
    expect(result.factors?.complexity).toBe(1);
    expect(result.warnings.join(' ')).toContain('Complexity');
  });

  it('gives every built-in type a positive, finite estimate at defaults', () => {
    for (const type of DEFAULT_ISSUE_TYPES) {
      const result = calculateIssueEffort(
        makeIssue({ typeId: type.id, riskBuffer: type.defaultRiskBuffer }),
        type,
        settings,
      );
      expect(Number.isFinite(result.totalHours), type.name).toBe(true);
      expect(result.totalHours, type.name).toBeGreaterThan(0);
      expect(sumSplit(result.hoursByRole), type.name).toBeCloseTo(result.totalHours, 6);
    }
  });

  it('keeps investigation dominant for severe bugs and light for change requests', () => {
    const sev1 = calculateIssueEffort(makeIssue({ typeId: 'bug-sev1' }), typeById('bug-sev1'), settings);
    const cr = calculateIssueEffort(
      makeIssue({ typeId: 'change-request' }),
      typeById('change-request'),
      settings,
    );

    const sev1AnalysisShare = sev1.activities!.analysis / sev1.subtotalHours;
    const crAnalysisShare = cr.activities!.analysis / cr.subtotalHours;
    expect(sev1AnalysisShare).toBeGreaterThan(crAnalysisShare);
  });
});

describe('skill and clarity multipliers', () => {
  it('leaves an estimate unchanged at the neutral levels', () => {
    // Senior and "fully specified" are both x1 by design, so adding these two
    // parameters must not move a single existing number.
    const result = calculateIssueEffort(makeIssue(), typeById('bug-sev3'), settings);
    expect(result.factors?.skill).toBe(1);
    expect(result.factors?.clarity).toBe(1);
    expect(result.totalHours).toBeCloseTo(13.15, 10);
  });

  it('scales development hours by skill', () => {
    const junior = calculateIssueEffort(makeIssue({ skillId: 'junior' }), typeById('bug-sev3'), settings);
    const principal = calculateIssueEffort(
      makeIssue({ skillId: 'principal' }),
      typeById('bug-sev3'),
      settings,
    );

    expect(junior.factors?.adjustedDevelopmentHours).toBeCloseTo(4 * 1.9, 10);
    expect(principal.factors?.adjustedDevelopmentHours).toBeCloseTo(4 * 0.8, 10);
    expect(junior.totalHours).toBeGreaterThan(principal.totalHours);
  });

  it('scales development hours by clarity', () => {
    const vague = calculateIssueEffort(
      makeIssue({ clarityId: 'intermittent' }),
      typeById('bug-sev3'),
      settings,
    );
    expect(vague.factors?.clarity).toBe(2.5);
    expect(vague.factors?.adjustedDevelopmentHours).toBeCloseTo(4 * 2.5, 10);
  });

  it('compounds skill and clarity with the other three multipliers', () => {
    const result = calculateIssueEffort(
      makeIssue({
        complexityId: 'high',
        familiarityId: 'unfamiliar',
        impactId: 'few',
        skillId: 'junior',
        clarityId: 'vague',
      }),
      typeById('bug-sev3'),
      settings,
    );
    // 4 x 1.75 x 1.8 x 1.3 x 1.9 x 1.6
    expect(result.factors?.adjustedDevelopmentHours).toBeCloseTo(4 * 1.75 * 1.8 * 1.3 * 1.9 * 1.6, 8);
  });

  it('treats a missing skill or clarity level as x1 without warning', () => {
    // A document saved before these parameters existed simply has no value.
    // It must keep working, and keep producing the number it always did.
    const result = calculateIssueEffort(
      makeIssue({ skillId: '', clarityId: '' }),
      typeById('bug-sev3'),
      settings,
    );
    expect(result.factors?.skill).toBe(1);
    expect(result.factors?.clarity).toBe(1);
    expect(result.totalHours).toBeCloseTo(13.15, 10);
    expect(result.warnings).toHaveLength(0);
  });
});

describe('fixed process overhead', () => {
  it('adds flat hours rather than scaling them', () => {
    const trivial = calculateIssueEffort(
      makeIssue({ typeId: 'hotfix', complexityId: 'trivial' }),
      typeById('hotfix'),
      settings,
    );
    const huge = calculateIssueEffort(
      makeIssue({ typeId: 'hotfix', complexityId: 'very-high' }),
      typeById('hotfix'),
      settings,
    );

    // The whole point: process cost is identical either side of a 6x change
    // in the size of the work.
    expect(trivial.fixedOverheadHours).toBe(3);
    expect(huge.fixedOverheadHours).toBe(3);
  });

  it('dominates the estimate for a tiny ticket and barely registers on a large one', () => {
    const tiny = calculateIssueEffort(
      makeIssue({ typeId: 'config-change', complexityId: 'trivial' }),
      typeById('config-change'),
      settings,
    );
    const large = calculateIssueEffort(
      makeIssue({ typeId: 'new-feature' }),
      typeById('new-feature'),
      settings,
    );

    expect(tiny.fixedOverheadHours / tiny.totalHours).toBeGreaterThan(0.3);
    expect(large.fixedOverheadHours / large.totalHours).toBeLessThan(0.05);
  });

  it('is not inflated by the contingency buffer', () => {
    const noBuffer = calculateIssueEffort(makeIssue({ riskBuffer: 0 }), typeById('bug-sev3'), settings);
    const bigBuffer = calculateIssueEffort(
      makeIssue({ riskBuffer: 100 }),
      typeById('bug-sev3'),
      settings,
    );

    expect(noBuffer.totalHours).toBeCloseTo(11 + 0.5, 10);
    expect(bigBuffer.totalHours).toBeCloseTo(11 + 11 + 0.5, 10);
    // Contingency covers unknowns in the work; the paperwork is a known cost.
    expect(bigBuffer.riskHours).toBeCloseTo(11, 10);
  });

  it('reaches the role split through its own mix', () => {
    const result = calculateIssueEffort(makeIssue(), typeById('bug-sev3'), settings);
    expect(sumSplit(result.hoursByRole)).toBeCloseTo(result.totalHours, 8);
  });

  it('does not apply to PERT or manual rows', () => {
    const manual = calculateIssueEffort(
      makeIssue({ method: 'manual', manualHours: 10 }),
      typeById('bug-sev3'),
      settings,
    );
    expect(manual.fixedOverheadHours).toBe(0);
    expect(manual.totalHours).toBe(10);
  });
});

describe('duration, as distinct from effort', () => {
  it('spreads effort over a realistic working day', () => {
    // 13.15 h at 8 h/day and 65% focus = 13.15 / 5.2 = 2.5288 working days,
    // versus 1.64 "ideal" days. The gap is meetings and context-switching.
    const result = calculateIssueEffort(makeIssue(), typeById('bug-sev3'), settings);
    expect(result.duration.workingDays).toBeCloseTo(13.15 / (8 * 0.65), 8);
    expect(result.duration.workingDays).toBeGreaterThan(result.totalDays);
  });

  it('adds blocked days to duration without adding a single person-hour', () => {
    const unblocked = calculateIssueEffort(makeIssue(), typeById('bug-sev3'), settings);
    const blocked = calculateIssueEffort(
      makeIssue({ blockedDays: 5 }),
      typeById('bug-sev3'),
      settings,
    );

    // This is the entire reason duration is modelled apart from effort.
    expect(blocked.totalHours).toBeCloseTo(unblocked.totalHours, 10);
    expect(blocked.totalCost).toBeCloseTo(unblocked.totalCost, 10);
    expect(blocked.duration.elapsedDays).toBeCloseTo(unblocked.duration.elapsedDays + 5, 8);
  });

  it('never divides by zero when the focus factor is misconfigured', () => {
    const broken: Settings = { ...settings, focusFactor: 0 };
    const result = calculateIssueEffort(makeIssue(), typeById('bug-sev3'), broken);
    expect(Number.isFinite(result.duration.elapsedDays)).toBe(true);
  });

  it('caps the focus factor at 1 — nobody is more than fully focused', () => {
    const overclocked: Settings = { ...settings, focusFactor: 3 };
    const result = calculateIssueEffort(makeIssue(), typeById('bug-sev3'), overclocked);
    expect(result.duration.workingDays).toBeCloseTo(result.totalDays, 8);
  });
});

describe('three-point (PERT) estimation', () => {
  it('computes the beta approximation and its spread', () => {
    const pert = calculatePert(4, 8, 20);
    // (4 + 32 + 20) / 6 = 9.3333 ; (20 - 4) / 6 = 2.6667
    expect(pert.expected).toBeCloseTo(9.33333, 5);
    expect(pert.standardDeviation).toBeCloseTo(2.66667, 5);
    expect(pert.low68).toBeCloseTo(6.66667, 5);
    expect(pert.high68).toBeCloseTo(12, 5);
    expect(pert.low95).toBeCloseTo(4, 5);
    expect(pert.high95).toBeCloseTo(14.66667, 5);
  });

  it('collapses to a point estimate when all three values agree', () => {
    const pert = calculatePert(6, 6, 6);
    expect(pert.expected).toBeCloseTo(6, 10);
    expect(pert.standardDeviation).toBe(0);
  });

  it('never reports a negative lower bound', () => {
    const pert = calculatePert(0, 1, 40);
    expect(pert.low95).toBe(0);
  });

  it('drives the issue total and skips the activity breakdown', () => {
    const result = calculateIssueEffort(
      makeIssue({ method: 'pert', optimistic: 4, mostLikely: 8, pessimistic: 20 }),
      typeById('bug-sev3'),
      settings,
    );
    expect(result.totalHours).toBeCloseTo(9.33333, 5);
    expect(result.activities).toBeNull();
    expect(sumSplit(result.hoursByRole)).toBeCloseTo(result.totalHours, 8);
  });

  it('warns when the three points are out of order', () => {
    const result = calculateIssueEffort(
      makeIssue({ method: 'pert', optimistic: 20, mostLikely: 8, pessimistic: 4 }),
      typeById('bug-sev3'),
      settings,
    );
    expect(result.warnings.join(' ')).toContain('Optimistic');
  });
});

describe('manual estimation', () => {
  it('uses the entered hours verbatim', () => {
    const result = calculateIssueEffort(
      makeIssue({ method: 'manual', manualHours: 12 }),
      typeById('bug-sev3'),
      settings,
    );
    expect(result.totalHours).toBe(12);
    expect(result.totalDays).toBeCloseTo(1.5, 10);
    expect(result.activities).toBeNull();
  });

  it('ignores factor inputs entirely', () => {
    const a = calculateIssueEffort(
      makeIssue({ method: 'manual', manualHours: 12, complexityId: 'very-high' }),
      typeById('bug-sev3'),
      settings,
    );
    const b = calculateIssueEffort(
      makeIssue({ method: 'manual', manualHours: 12, complexityId: 'trivial' }),
      typeById('bug-sev3'),
      settings,
    );
    expect(a.totalHours).toBe(b.totalHours);
  });
});

describe('input hardening', () => {
  it('treats negative and non-numeric input as zero rather than exploding', () => {
    const result = calculateIssueEffort(
      makeIssue({ method: 'manual', manualHours: -50 }),
      typeById('bug-sev3'),
      settings,
    );
    expect(result.totalHours).toBe(0);
    expect(Number.isFinite(result.totalDays)).toBe(true);
  });

  it('falls back to 8h/day when hoursPerDay is zero', () => {
    const broken: Settings = { ...settings, hoursPerDay: 0 };
    const result = calculateIssueEffort(
      makeIssue({ method: 'manual', manualHours: 16 }),
      typeById('bug-sev3'),
      broken,
    );
    expect(result.totalDays).toBe(2);
  });

  it('normalises a role-weight row that does not sum to 1', () => {
    const skewed: Settings = {
      ...settings,
      roleWeights: {
        ...settings.roleWeights,
        development: { dev: 4, qa: 0, ba: 0, devops: 0 },
      },
    };
    const result = calculateIssueEffort(makeIssue(), typeById('bug-sev3'), skewed);
    expect(sumSplit(result.hoursByRole)).toBeCloseTo(result.totalHours, 8);
  });

  it('falls back to the developer when a role-weight row is all zeros', () => {
    const zeroed: Settings = {
      ...settings,
      roleWeights: {
        ...settings.roleWeights,
        qaRegression: { dev: 0, qa: 0, ba: 0, devops: 0 },
      },
    };
    const result = calculateIssueEffort(makeIssue(), typeById('bug-sev3'), zeroed);
    expect(sumSplit(result.hoursByRole)).toBeCloseTo(result.totalHours, 8);
    expect(result.hoursByRole.qa).toBeCloseTo(0.1 * 1.15 + 0.5 * 0.1, 8); // UAT support + overhead share
  });
});

describe('portfolio roll-up', () => {
  const issues: Issue[] = [
    makeIssue({ id: 'a', typeId: 'bug-sev3' }),
    makeIssue({ id: 'b', typeId: 'bug-sev3', complexityId: 'high' }),
    makeIssue({ id: 'c', typeId: 'change-request', method: 'manual', manualHours: 40 }),
  ];

  function resultsFor(list: Issue[]) {
    return new Map(
      list.map((i) => [i.id, calculateIssueEffort(i, DEFAULT_ISSUE_TYPES.find((t) => t.id === i.typeId), settings)]),
    );
  }

  it('sums hours and reconciles the activity chart with the grand total', () => {
    const results = resultsFor(issues);
    const totals = calculatePortfolioTotals(issues, results, DEFAULT_ISSUE_TYPES, settings);

    const summed = [...results.values()].reduce((s, r) => s + r.totalHours, 0);
    expect(totals.totalHours).toBeCloseTo(summed, 8);

    const activitySum = ACTIVITY_KEYS.reduce((s, k) => s + totals.hoursByActivity[k], 0);
    expect(
      activitySum +
        totals.contingencyHours +
        totals.fixedOverheadHours +
        totals.unbrokenDownHours,
    ).toBeCloseTo(totals.totalHours, 8);
  });

  it('reconciles role hours with the grand total', () => {
    const results = resultsFor(issues);
    const totals = calculatePortfolioTotals(issues, results, DEFAULT_ISSUE_TYPES, settings);
    expect(sumSplit(totals.hoursByRole)).toBeCloseTo(totals.totalHours, 8);
  });

  it('groups by type and excludes non-factor rows from the complexity split', () => {
    const results = resultsFor(issues);
    const totals = calculatePortfolioTotals(issues, results, DEFAULT_ISSUE_TYPES, settings);

    expect(totals.issueCount).toBe(3);
    expect(totals.hoursByType).toHaveLength(2);
    // Only the two factor-driven rows carry a meaningful complexity.
    const complexityCount = totals.hoursByComplexity.reduce((s, b) => s + b.count, 0);
    expect(complexityCount).toBe(2);
  });

  it('returns zeroes for an empty portfolio', () => {
    const totals = calculatePortfolioTotals([], new Map(), DEFAULT_ISSUE_TYPES, settings);
    expect(totals.totalHours).toBe(0);
    expect(totals.totalDays).toBe(0);
    for (const r of ROLE_KEYS) expect(totals.hoursByRole[r]).toBe(0);
  });
});

describe('estimate vs actual accuracy', () => {
  it('reports an empty sample when no actuals are logged', () => {
    const issues = [makeIssue({ id: 'a' })];
    const results = new Map([['a', calculateIssueEffort(issues[0], typeById('bug-sev3'), settings)]]);
    const stats = calculateAccuracy(issues, results);
    expect(stats.sampleSize).toBe(0);
    expect(stats.mape).toBe(0);
  });

  it('separates precision (MAPE) from calibration (bias)', () => {
    // Two issues estimated at 10h: one took 15h (+50%), one took 5h (-50%).
    // Precision is poor (MAPE 50) but calibration is perfect (bias 0).
    const issues: Issue[] = [
      makeIssue({ id: 'a', method: 'manual', manualHours: 10, actualHours: 15 }),
      makeIssue({ id: 'b', method: 'manual', manualHours: 10, actualHours: 5 }),
    ];
    const results = new Map(
      issues.map((i) => [i.id, calculateIssueEffort(i, typeById('bug-sev3'), settings)]),
    );
    const stats = calculateAccuracy(issues, results);

    expect(stats.sampleSize).toBe(2);
    expect(stats.mape).toBeCloseTo(50, 8);
    expect(stats.bias).toBeCloseTo(0, 8);
    expect(stats.overruns).toBe(1);
    expect(stats.underruns).toBe(1);
  });

  it('detects systematic under-estimation as positive bias', () => {
    const issues: Issue[] = [
      makeIssue({ id: 'a', method: 'manual', manualHours: 10, actualHours: 13 }),
      makeIssue({ id: 'b', method: 'manual', manualHours: 20, actualHours: 26 }),
    ];
    const results = new Map(
      issues.map((i) => [i.id, calculateIssueEffort(i, typeById('bug-sev3'), settings)]),
    );
    const stats = calculateAccuracy(issues, results);

    expect(stats.bias).toBeCloseTo(30, 8);
    expect(stats.variancePercent).toBeCloseTo(30, 8);
    expect(stats.withinTenPercent).toBe(0);
  });

  it('counts an estimate inside +/-10% as accurate', () => {
    const issues: Issue[] = [makeIssue({ id: 'a', method: 'manual', manualHours: 10, actualHours: 10.5 })];
    const results = new Map(
      issues.map((i) => [i.id, calculateIssueEffort(i, typeById('bug-sev3'), settings)]),
    );
    const stats = calculateAccuracy(issues, results);
    expect(stats.withinTenPercent).toBe(1);
    expect(stats.overruns).toBe(0);
  });

  it('skips issues whose estimate is zero to avoid dividing by zero', () => {
    const issues: Issue[] = [makeIssue({ id: 'a', method: 'manual', manualHours: 0, actualHours: 5 })];
    const results = new Map(
      issues.map((i) => [i.id, calculateIssueEffort(i, typeById('bug-sev3'), settings)]),
    );
    const stats = calculateAccuracy(issues, results);
    expect(stats.sampleSize).toBe(0);
    expect(Number.isFinite(stats.mape)).toBe(true);
  });
});
