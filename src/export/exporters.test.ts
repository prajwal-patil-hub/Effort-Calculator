import { describe, expect, it } from 'vitest';

import { DEFAULT_ISSUE_TYPES, DEFAULT_SETTINGS } from '../defaults';
import { calculateAccuracy, calculateIssueEffort, calculatePortfolioTotals } from '../calc/effort';
import { blankIssue } from '../store/factories';
import type { EffortResult, Issue } from '../types';
import { buildCsv, importCsv, parseCsv, type ExportBundle } from './exporters';

const settings = DEFAULT_SETTINGS;
const issueTypes = DEFAULT_ISSUE_TYPES;

function makeBlank(): Issue {
  return blankIssue(issueTypes, settings);
}

function bundleFor(issues: Issue[]): ExportBundle {
  const results = new Map<string, EffortResult>(
    issues.map((i) => [
      i.id,
      calculateIssueEffort(i, issueTypes.find((t) => t.id === i.typeId), settings),
    ]),
  );
  return {
    issues,
    results,
    issueTypes,
    settings,
    totals: calculatePortfolioTotals(issues, results, issueTypes, settings),
    accuracy: calculateAccuracy(issues, results),
  };
}

describe('CSV parser', () => {
  it('handles quoted fields, escaped quotes and embedded newlines', () => {
    const rows = parseCsv('a,b,c\r\n"has, comma","has ""quotes""","line\nbreak"');
    expect(rows).toHaveLength(2);
    expect(rows[1]).toEqual(['has, comma', 'has "quotes"', 'line\nbreak']);
  });

  it('strips a UTF-8 BOM', () => {
    const rows = parseCsv('﻿Reference,Issue Type\r\nA,B');
    expect(rows[0][0]).toBe('Reference');
  });

  it('drops entirely blank lines', () => {
    expect(parseCsv('a,b\r\n\r\n1,2\r\n')).toHaveLength(2);
  });
});

describe('CSV round-trip', () => {
  const issues: Issue[] = [
    {
      ...makeBlank(),
      reference: 'INC-1',
      typeId: 'bug-sev1',
      description: 'Payments failing, comma included, and "quotes" too',
      method: 'factor',
      complexityId: 'high',
      familiarityId: 'unfamiliar',
      impactId: 'few',
      skillId: 'junior',
      clarityId: 'intermittent',
      riskBuffer: 30,
      blockedDays: 4,
      actualHours: 40,
      notes: 'multi\nline note',
    },
    {
      ...makeBlank(),
      reference: 'CR-2',
      typeId: 'change-request',
      description: 'Add a column',
      method: 'pert',
      optimistic: 6,
      mostLikely: 12,
      pessimistic: 40,
    },
    {
      ...makeBlank(),
      reference: 'OPS-3',
      typeId: 'config-change',
      description: 'Raise timeout',
      method: 'manual',
      manualHours: 3.5,
    },
  ];

  it('survives export then import with every driver intact', () => {
    const csv = buildCsv(bundleFor(issues));
    const { issues: reimported, warnings } = importCsv(csv, issueTypes, settings, makeBlank);

    expect(warnings).toHaveLength(0);
    expect(reimported).toHaveLength(3);

    const [a, b, c] = reimported;

    expect(a.reference).toBe('INC-1');
    expect(a.typeId).toBe('bug-sev1');
    expect(a.description).toBe('Payments failing, comma included, and "quotes" too');
    expect(a.method).toBe('factor');
    expect(a.complexityId).toBe('high');
    expect(a.familiarityId).toBe('unfamiliar');
    expect(a.impactId).toBe('few');
    expect(a.riskBuffer).toBe(30);
    expect(a.skillId).toBe('junior');
    expect(a.clarityId).toBe('intermittent');
    expect(a.blockedDays).toBe(4);
    expect(a.actualHours).toBe(40);
    expect(a.notes).toBe('multi\nline note');

    expect(b.method).toBe('pert');
    expect(b.optimistic).toBe(6);
    expect(b.mostLikely).toBe(12);
    expect(b.pessimistic).toBe(40);

    expect(c.method).toBe('manual');
    expect(c.manualHours).toBe(3.5);
    expect(c.actualHours).toBeNull();
  });

  it('reproduces identical estimates after the round-trip', () => {
    const csv = buildCsv(bundleFor(issues));
    const { issues: reimported } = importCsv(csv, issueTypes, settings, makeBlank);

    for (let i = 0; i < issues.length; i += 1) {
      const before = calculateIssueEffort(
        issues[i],
        issueTypes.find((t) => t.id === issues[i].typeId),
        settings,
      );
      const after = calculateIssueEffort(
        reimported[i],
        issueTypes.find((t) => t.id === reimported[i].typeId),
        settings,
      );
      expect(after.totalHours).toBeCloseTo(before.totalHours, 6);
    }
  });

  it('falls back and warns on an unknown issue type', () => {
    const csv = ['Reference,Issue Type,Description', 'X-1,Not A Real Type,something'].join('\r\n');
    const { issues: imported, warnings } = importCsv(csv, issueTypes, settings, makeBlank);

    expect(imported).toHaveLength(1);
    expect(imported[0].typeId).toBe(issueTypes[0].id);
    expect(warnings.join(' ')).toContain('Not A Real Type');
  });

  it('rejects a file that is not one of ours', () => {
    const { issues: imported, warnings } = importCsv('foo,bar\r\n1,2', issueTypes, settings, makeBlank);
    expect(imported).toHaveLength(0);
    expect(warnings[0]).toContain('Issue Type');
  });

  it('reports an empty file rather than throwing', () => {
    const { issues: imported, warnings } = importCsv('', issueTypes, settings, makeBlank);
    expect(imported).toHaveLength(0);
    expect(warnings).toHaveLength(1);
  });
});
