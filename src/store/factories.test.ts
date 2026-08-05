import { describe, expect, it } from 'vitest';

import { DEFAULT_ISSUE_TYPES, DEFAULT_SETTINGS, SCHEMA_VERSION } from '../defaults';
import { calculateIssueEffort } from '../calc/effort';
import { blankIssue, reconcile } from './factories';

/**
 * Upgrading the app must never silently change a number the user has already
 * quoted to somebody. These tests pin that promise for the v1 → v2 migration,
 * which introduced skill, clarity, fixed overhead and duration.
 */
describe('loading a schema v1 document', () => {
  // A v1 save: no skillId/clarityId/blockedDays on issues, no
  // fixedOverheadHours on types, no skill/clarity tables or focus factor.
  const v1 = {
    version: 1,
    issues: [
      {
        id: 'a',
        reference: 'INC-1',
        typeId: 'bug-sev3',
        description: 'legacy issue',
        method: 'factor',
        complexityId: 'medium',
        familiarityId: 'familiar',
        impactId: 'single',
        riskBuffer: 15,
        optimistic: 0,
        mostLikely: 0,
        pessimistic: 0,
        manualHours: 0,
        actualHours: null,
        notes: '',
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    ],
    issueTypes: DEFAULT_ISSUE_TYPES.map(({ fixedOverheadHours: _drop, ...rest }) => rest),
    settings: (() => {
      const {
        skillLevels: _s,
        clarityLevels: _c,
        overheadRoleMix: _o,
        focusFactor: _f,
        ...rest
      } = DEFAULT_SETTINGS;
      return rest;
    })(),
  };

  it('stamps the current schema version', () => {
    expect(reconcile(v1).version).toBe(SCHEMA_VERSION);
  });

  it('fills in the new settings tables from defaults', () => {
    const state = reconcile(v1);
    expect(state.settings.skillLevels.length).toBeGreaterThan(0);
    expect(state.settings.clarityLevels.length).toBeGreaterThan(0);
    expect(state.settings.focusFactor).toBe(DEFAULT_SETTINGS.focusFactor);
    expect(state.settings.overheadRoleMix).toEqual(DEFAULT_SETTINGS.overheadRoleMix);
  });

  it('defaults fixed overhead to zero rather than the shipped figure', () => {
    // Adopting the shipped overhead automatically would inflate every saved
    // estimate on upgrade. The user opts in via "Restore built-ins".
    const state = reconcile(v1);
    for (const type of state.issueTypes) expect(type.fixedOverheadHours).toBe(0);
  });

  it('reproduces the exact estimate the v1 build produced', () => {
    const state = reconcile(v1);
    const issue = state.issues[0];
    const type = state.issueTypes.find((t) => t.id === issue.typeId);
    const result = calculateIssueEffort(issue, type, state.settings);

    // v1 arithmetic: 4 x 2.75 = 11, +15% = 12.65. No overhead, no new factors.
    expect(result.totalHours).toBeCloseTo(12.65, 10);
    expect(result.factors?.skill).toBe(1);
    expect(result.factors?.clarity).toBe(1);
    expect(result.fixedOverheadHours).toBe(0);
  });

  it('gives migrated issues usable values for the new fields', () => {
    const issue = reconcile(v1).issues[0];
    expect(issue.skillId).toBe('senior');
    expect(issue.clarityId).toBe('clear');
    expect(issue.blockedDays).toBe(0);
  });

  it('preserves the issue id rather than reassigning it', () => {
    expect(reconcile(v1).issues[0].id).toBe('a');
  });
});

describe('reconcile hardening', () => {
  it('returns a working document for junk input', () => {
    for (const junk of [null, undefined, 42, 'nonsense', []]) {
      const state = reconcile(junk);
      expect(state.issueTypes.length).toBeGreaterThan(0);
      expect(state.settings.hoursPerDay).toBeGreaterThan(0);
      expect(state.issues).toEqual([]);
    }
  });

  it('keeps a user-customised catalog instead of overwriting it', () => {
    const custom = { ...DEFAULT_ISSUE_TYPES[0], id: 'mine', name: 'My type', baseHours: 99 };
    const state = reconcile({ version: 2, issues: [], issueTypes: [custom], settings: {} });
    expect(state.issueTypes).toHaveLength(1);
    expect(state.issueTypes[0].baseHours).toBe(99);
  });

  it('produces a blank issue that estimates without warnings', () => {
    const issue = blankIssue(DEFAULT_ISSUE_TYPES, DEFAULT_SETTINGS);
    const type = DEFAULT_ISSUE_TYPES.find((t) => t.id === issue.typeId);
    const result = calculateIssueEffort(issue, type, DEFAULT_SETTINGS);
    expect(result.warnings).toHaveLength(0);
    expect(result.totalHours).toBeGreaterThan(0);
  });
});
